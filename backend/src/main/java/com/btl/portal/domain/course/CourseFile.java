package com.btl.portal.domain.course;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * THE COURSE A GPX FILE HOLDS, AND NOTHING ELSE OF IT.
 *
 * <p>One track (or one route, where the file has no track) with a height at every point, and the named points beside it.
 * The author, the program, the times and every extension are read past and never kept, so nothing downstream can publish
 * them.
 *
 * <p><b>The file is not trusted.</b> A DOCTYPE is refused where it stands, so no entity is ever declared, and nothing
 * outside the file can be named; the number of points and the reach of the course are bounded before anything is
 * computed from them.
 */
public record CourseFile(List<CoursePoint> track, List<Beside> beside) {

	/** Whether the whole of it is of a known height: one of which only a part is has no profile that would not lie. */
	boolean hasHeights() {
		return track.stream().noneMatch(CoursePoint::isOfUnknownHeight);
	}

	/** A named point of the file; {@code words} is everything it says about itself, for guessing its kind. */
	record Beside(String name, String words, double lat, double lon) {
	}

	/** A recording of twelve hours with a point every second is 43.200. */
	static final int POINTS_AT_MOST = 50_000;

	static final int BESIDE_AT_MOST = 200;

	/** About a hundred kilometres each way: more than any course, and few enough tiles for the ground under it. */
	static final double DEGREES_AT_MOST = 1.5;

	static final int A_NAME_AT_MOST = 120;

	private static final double METRES_AT_LEAST = 100;

	/**
	 * Between two known heights this near to one another the course goes evenly from one to the other, and this far before
	 * the first of them and after the last it is level: a watch that has just been started does not know how high it is.
	 */
	private static final double A_GAP_AT_MOST = 200;

	/**
	 * „Left_slight", „Right_at_fork_turn", „Straight": what a planner marks a turn with, so that a watch says it aloud. It is
	 * no place by the course, and a file may hold hundreds of them.
	 *
	 * <p><b>Searched for and never matched against the whole text</b>: a pattern that takes anything before the word and
	 * anything after it, matched as a whole, costs the square of the length of a text the file chooses, and a file of
	 * 200 KB held a request for forty seconds. A text longer than {@link #A_TURN_AT_MOST} marks no turn and is not
	 * searched at all.
	 */
	private static final Pattern A_TURN = Pattern.compile("(?i)(?:^|[_ ])(?:left|right|straight|u-?turn|turn)(?:[_ ]|$)");

	static final int A_TURN_AT_MOST = 100;

	private static final double LOWEST = -500;

	private static final double HIGHEST = 9000;

	/** Mercator, which the tiles of heights are cut by, ends here. */
	private static final double FARTHEST_NORTH = 85;

	private static final Set<String> SAID = Set.of("name", "cmt", "desc", "sym", "type");

	private static final XMLInputFactory XML = safe();

	private static XMLInputFactory safe() {
		XMLInputFactory xml = XMLInputFactory.newDefaultFactory();
		xml.setProperty(XMLInputFactory.SUPPORT_DTD, false);
		xml.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
		xml.setProperty(XMLInputFactory.IS_COALESCING, true);

		return xml;
	}

	/** @throws NotACourse with the reason the file is refused by */
	public static CourseFile of(byte[] file) throws NotACourse {
		try {
			return new Reading(XML.createXMLStreamReader(new ByteArrayInputStream(file))).whole();
		}
		catch (XMLStreamException | NumberFormatException notGpx) {
			throw new NotACourse(NotACourse.THIS_IS_NOT_A_COURSE);
		}
	}

	private static final class Reading {

		private final XMLStreamReader xml;

		private final List<List<CoursePoint>> tracks = new ArrayList<>();

		private final List<List<CoursePoint>> routes = new ArrayList<>();

		private final List<Beside> beside = new ArrayList<>();

		private int points;

		Reading(XMLStreamReader xml) {
			this.xml = xml;
		}

		CourseFile whole() throws XMLStreamException, NotACourse {
			boolean insideGpx = false;

			while (xml.hasNext()) {
				int met = xml.next();

				if (met == XMLStreamConstants.DTD) {
					throw new NotACourse(NotACourse.THIS_IS_NOT_A_COURSE);
				}

				if (met == XMLStreamConstants.START_ELEMENT) {
					if (!insideGpx && !xml.getLocalName().equals("gpx")) {
						throw new NotACourse(NotACourse.THIS_IS_NOT_A_COURSE);
					}

					insideGpx = true;
					begins(xml.getLocalName());
				}
			}

			return new CourseFile(theOneTrack(), beside);
		}

		private void begins(String element) throws XMLStreamException, NotACourse {
			switch (element) {
				case "trk" -> tracks.add(new ArrayList<>());
				case "rte" -> routes.add(new ArrayList<>());
				case "trkpt" -> aPointOf(tracks);
				case "rtept" -> aPointOf(routes);
				case "wpt" -> aPointBeside();
				default -> {
					/* metadata, extensions and whatever a program adds: read past */
				}
			}
		}

		private void aPointOf(List<List<CoursePoint>> lines) throws XMLStreamException, NotACourse {
			if (lines.isEmpty()) {
				throw new NotACourse(NotACourse.THIS_IS_NOT_A_COURSE);
			}

			points++;

			if (points > POINTS_AT_MOST) {
				throw new NotACourse(NotACourse.THE_COURSE_HAS_TOO_MANY_POINTS);
			}

			double lat = degrees("lat", FARTHEST_NORTH);
			double lon = degrees("lon", 180);
			String[] height = {"NaN"};

			children((name, text) -> {
				if (!text.isEmpty()) {
					height[0] = text;
				}
			}, Set.of("ele"));

			double ele = Double.parseDouble(height[0]);
			lines.getLast().add(new CoursePoint(lat, lon, Double.isNaN(ele) ? ele : within(ele, LOWEST, HIGHEST)));
		}

		/** One with no name is a corner of a line that some programs write out twice, and says nothing to anybody. */
		private void aPointBeside() throws XMLStreamException, NotACourse {
			double lat = degrees("lat", FARTHEST_NORTH);
			double lon = degrees("lon", 180);
			String[] called = {""};
			boolean[] isATurn = {false};
			StringBuilder words = new StringBuilder();

			children((name, text) -> {
				if (name.equals("name")) {
					called[0] = text;
				}
				else if (name.equals("sym") || name.equals("type")) {
					isATurn[0] |= text.length() <= A_TURN_AT_MOST && A_TURN.matcher(text).find();
				}

				words.append(text).append('\n');
			}, SAID);

			if (called[0].isEmpty() || isATurn[0]) {
				return;
			}

			if (beside.size() == BESIDE_AT_MOST) {
				throw new NotACourse(NotACourse.THE_COURSE_HAS_TOO_MANY_POINTS);
			}

			beside.add(new Beside(aName(called[0]), words.toString(), lat, lon));
		}

		private interface Said {
			void is(String name, String text);
		}

		/** The text of the elements standing directly under the one just begun; what they hold themselves is read past. */
		private void children(Said said, Set<String> asked) throws XMLStreamException {
			int deep = 0;

			while (deep >= 0) {
				int met = xml.next();

				if (met == XMLStreamConstants.START_ELEMENT) {
					String name = xml.getLocalName();

					if (deep == 0 && asked.contains(name)) {
						said.is(name, xml.getElementText().strip());
					}
					else {
						deep++;
					}
				}
				else if (met == XMLStreamConstants.END_ELEMENT) {
					deep--;
				}
			}
		}

		private double degrees(String attribute, double most) throws NotACourse {
			String written = xml.getAttributeValue(null, attribute);

			if (written == null) {
				throw new NotACourse(NotACourse.THIS_IS_NOT_A_COURSE);
			}

			return within(Double.parseDouble(written), -most, most);
		}

		/** A number that is none ({@code NaN}) is in no range, and so is refused here too. */
		private static double within(double value, double least, double most) throws NotACourse {
			if (value >= least && value <= most) {
				return value;
			}

			throw new NotACourse(NotACourse.THE_COURSE_IS_OFF_THE_MAP);
		}

		private List<CoursePoint> theOneTrack() throws NotACourse {
			List<List<CoursePoint>> usable = tracks.stream().filter(Reading::goesSomewhere).toList();

			if (usable.isEmpty()) {
				usable = routes.stream().filter(Reading::goesSomewhere).toList();
			}

			if (usable.isEmpty()) {
				throw new NotACourse(NotACourse.THE_COURSE_HAS_NO_TRACK);
			}

			if (usable.size() > 1) {
				throw new NotACourse(NotACourse.THE_COURSE_HAS_MORE_THAN_ONE_TRACK);
			}

			List<CoursePoint> track = usable.getFirst();

			Box reach = Box.around(track);

			if (reach.north() - reach.south() > DEGREES_AT_MOST || reach.east() - reach.west() > DEGREES_AT_MOST) {
				throw new NotACourse(NotACourse.THE_COURSE_IS_OFF_THE_MAP);
			}

			return withTheSmallGapsFilled(track);
		}

		/** Nought all the way is what a program writes that knows no heights. */
		private static List<CoursePoint> withTheSmallGapsFilled(List<CoursePoint> track) {
			if (track.stream().allMatch(point -> point.ele() == 0)) {
				return track.stream().map(point -> new CoursePoint(point.lat(), point.lon(), Double.NaN)).toList();
			}

			List<CoursePoint> filled = new ArrayList<>(track);
			int known = -1;

			for (int at = 0; at < track.size(); at++) {
				if (track.get(at).isOfUnknownHeight()) {
					continue;
				}

				fill(filled, known, at);
				known = at;
			}

			fill(filled, known, track.size());

			return List.copyOf(filled);
		}

		/** What is between these two, neither of which is of it; the one past an end of the track is as high as the other. */
		private static void fill(List<CoursePoint> track, int after, int before) {
			int from = Math.max(after, 0);
			int to = Math.min(before, track.size() - 1);
			double low = track.get(after < 0 ? to : from).ele();
			double high = track.get(before > to ? from : to).ele();
			double[] along = new double[to - from + 1];

			for (int at = from + 1; at <= to; at++) {
				along[at - from] = along[at - from - 1] + OnTheEllipsoid.between(track.get(at - 1), track.get(at));
			}

			double gap = along[to - from];

			for (int at = after + 1; at < before && gap <= A_GAP_AT_MOST; at++) {
				CoursePoint point = track.get(at);
				double part = gap == 0 ? 0 : along[at - from] / gap;
				track.set(at, new CoursePoint(point.lat(), point.lon(), low + (high - low) * part));
			}
		}

		/** A track a watch began and dropped is not a second course. */
		private static boolean goesSomewhere(List<CoursePoint> line) {
			double metres = 0;

			for (int at = 1; at < line.size(); at++) {
				metres += OnTheEllipsoid.between(line.get(at - 1), line.get(at));
			}

			return metres >= METRES_AT_LEAST;
		}

		private static String aName(String written) {
			String one = written.replaceAll("\\s+", " ");

			return one.codePointCount(0, one.length()) <= A_NAME_AT_MOST ? one
					: one.substring(0, one.offsetByCodePoints(0, A_NAME_AT_MOST)).strip();
		}
	}
}
