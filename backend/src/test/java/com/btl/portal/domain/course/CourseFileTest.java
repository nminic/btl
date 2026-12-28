package com.btl.portal.domain.course;

import com.btl.portal.domain.course.CourseMeasured.Placed;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.provider.MethodSource;

import java.io.IOException;
import java.io.OutputStream;
import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.Stream;

import static com.btl.portal.domain.course.Courses.beside;
import static com.btl.portal.domain.course.Courses.gpx;
import static com.btl.portal.domain.course.Courses.north;
import static com.btl.portal.domain.course.Courses.point;
import static com.btl.portal.domain.course.Courses.planned;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A file read as a course, or refused by a reason of its own; and the file that is offered for a watch. */
class CourseFileTest {

	private static final String A_TRACK = north(100, at -> 100 + at);

	record Refused(String why, String reason, byte[] file) {

		@Override
		public String toString() {
			return why;
		}
	}

	private static Refused refused(String why, String reason, String inside) {
		return new Refused(why, reason, gpx(inside));
	}

	static Stream<Refused> refusals() {
		String notOne = NotACourse.THIS_IS_NOT_A_COURSE;

		return Stream.of(new Refused("no XML at all", notOne, "PK zip".getBytes(StandardCharsets.UTF_8)),
				new Refused("cut in the middle", notOne, "<gpx><trk><trkseg>".getBytes(StandardCharsets.UTF_8)),
				new Refused("another document", notOne, ("<kml>" + A_TRACK + "</kml>").getBytes(StandardCharsets.UTF_8)),
				new Refused("a DOCTYPE with nothing in it", notOne,
						("<!DOCTYPE gpx><gpx>" + A_TRACK + "</gpx>").getBytes(StandardCharsets.UTF_8)),
				new Refused("an entity that names a file", notOne,
						("<!DOCTYPE gpx [<!ENTITY x SYSTEM \"file:///etc/passwd\">]><gpx>" + beside(45, 20, "&x;", "")
								+ A_TRACK + "</gpx>").getBytes(StandardCharsets.UTF_8)),
				refused("a point of no track", notOne, point("trkpt", 45, 20, 1) + A_TRACK),
				refused("a latitude left out", notOne, "<trk><trkseg><trkpt lon=\"20\"/></trkseg></trk>"),
				refused("a latitude that is no number", notOne, "<trk><trkseg><trkpt lat=\"a\" lon=\"20\"/></trkseg></trk>"),
				refused("nothing but points beside", NotACourse.THE_COURSE_HAS_NO_TRACK, beside(45, 20, "Voda", "")),
				refused("a track that goes nowhere", NotACourse.THE_COURSE_HAS_NO_TRACK, north(9, at -> 100)),
				refused("two tracks", NotACourse.THE_COURSE_HAS_MORE_THAN_ONE_TRACK, A_TRACK + A_TRACK),
				refused("no such latitude", NotACourse.THE_COURSE_IS_OFF_THE_MAP,
						"<trk><trkseg>" + point("trkpt", 85.1, 20, 1) + "</trkseg></trk>"),
				refused("no such longitude", NotACourse.THE_COURSE_IS_OFF_THE_MAP,
						"<trk><trkseg>" + point("trkpt", 45, -180.1, 1) + "</trkseg></trk>"),
				refused("a latitude that is not a number", NotACourse.THE_COURSE_IS_OFF_THE_MAP,
						"<trk><trkseg><trkpt lat=\"NaN\" lon=\"20\"/></trkseg></trk>"),
				refused("above every mountain", NotACourse.THE_COURSE_IS_OFF_THE_MAP, north(100, at -> 9001)),
				refused("under every sea", NotACourse.THE_COURSE_IS_OFF_THE_MAP, north(100, at -> -501)),
				refused("across a country, north", NotACourse.THE_COURSE_IS_OFF_THE_MAP, "<trk><trkseg>"
						+ point("trkpt", 45, 20, 1) + point("trkpt", 46.6, 20, 1) + "</trkseg></trk>"),
				refused("across a country, east", NotACourse.THE_COURSE_IS_OFF_THE_MAP, "<trk><trkseg>"
						+ point("trkpt", 45, 20, 1) + point("trkpt", 45, 21.6, 1) + "</trkseg></trk>"),
				refused("a point too many", NotACourse.THE_COURSE_HAS_TOO_MANY_POINTS,
						"<trk>" + "<trkpt lat=\"45\" lon=\"20\"/>".repeat(CourseFile.POINTS_AT_MOST + 1) + "</trk>"),
				refused("a point beside too many", NotACourse.THE_COURSE_HAS_TOO_MANY_POINTS,
						beside(45, 20, "Most", "").repeat(CourseFile.BESIDE_AT_MOST + 1) + A_TRACK));
	}

	@ParameterizedTest
	@MethodSource("refusals")
	void isRefusedByItsOwnReason(Refused one) {
		assertThatThrownBy(() -> CourseFile.of(one.file())).isInstanceOf(NotACourse.class).hasMessage(one.reason());
	}

	/** The edges of what is refused above are taken: the most points there may be, and the farthest a course may reach. */
	@Test
	void theMostThereMayBeIsTaken() throws Exception {
		assertThat(CourseFile.of(gpx(A_TRACK + beside(45, 20, "Most", "").repeat(CourseFile.BESIDE_AT_MOST)
				+ beside(45, 20, "", "bez naziva"))).beside())
				.hasSize(CourseFile.BESIDE_AT_MOST);
		assertThat(CourseFile.of(gpx("<trk>" + point("trkpt", 45, 20, 1) + point("trkpt", 46.5, 21.5, 1) + "</trk>"))
				.track()).hasSize(2);
		assertThat(CourseFile.of(gpx("<trk>" + "<trkpt lat=\"45\" lon=\"20\"><ele>1</ele></trkpt>"
				.repeat(CourseFile.POINTS_AT_MOST - 1) + point("trkpt", 45.1, 20, 1) + "</trk>")).track())
				.hasSize(CourseFile.POINTS_AT_MOST);
	}

	@Test
	void theTrackIsReadWholeWithEverythingElseReadPast() throws Exception {
		CourseFile file = CourseFile.of(gpx("<metadata><name>Not this</name><time>2026-01-01T00:00:00Z</time></metadata>"
				+ "<wpt lat=\"45.0001\" lon=\"20.0002\"><name> Izvor\n  pod  brdom </name><desc>okrepa</desc>"
				+ "<extensions><name>Nor this</name></extensions><time>2026-01-01T00:00:00Z</time></wpt>"
				/* a track a watch began and dropped, and a route beside a track */
				+ "<trk><trkseg>" + point("trkpt", 44, 20, 5) + "</trkseg></trk><rte>" + point("rtept", 45, 20, 1)
				+ point("rtept", 45.1, 20, 1) + "</rte>"
				/* two pieces of one track are one course */
				+ "<trk><trkseg>" + point("trkpt", 45, 20, 1) + "</trkseg><trkseg><trkpt lat=\"45.01\" lon=\"20.02\">"
				+ "<extensions><ele>999</ele></extensions><ele>7.5</ele></trkpt></trkseg></trk>"));

		assertThat(file.track()).containsExactly(new CoursePoint(45, 20, 1), new CoursePoint(45.01, 20.02, 7.5));
		assertThat(file.beside()).containsExactly(
				new CourseFile.Beside("Izvor pod brdom", "Izvor\n  pod  brdom\nokrepa\n", 45.0001, 20.0002));
	}

	/** What a planner writes at a corner of its own line or at a bend of the road, so that a watch says it aloud. */
	@ParameterizedTest
	@CsvSource({"sym,Left_slight,0", "sym,Straight,0", "sym,Right,0", "type,Right_at_fork_turn,0", "type,Slight_right_turn,0",
			"sym,U-turn,0", "sym,Water Source,1", "sym,'Flag, Red',1", "type,Waypoint,1", "cmt,Turn left,1"})
	void aTurnIsNoPlaceByTheCourse(String element, String text, int kept) throws Exception {
		String point = beside(45, 20, "Skreni", "").replace("<cmt></cmt>", "<" + element + ">" + text + "</" + element + ">");

		assertThat(CourseFile.of(gpx(point + A_TRACK)).beside()).hasSize(kept);
	}

	private static List<Double> heights(String track) throws Exception {
		return CourseFile.of(gpx(track)).track().stream().map(CoursePoint::ele).toList();
	}

	private static String without(int from, int to) {
		String track = A_TRACK;

		for (int at = from; at < to; at++) {
			track = track.replace("<ele>" + (100 + at) + ".00</ele>", "");
		}

		return track;
	}

	/** A point of {@link #A_TRACK} is 11,1 metres from the next and a metre higher. */
	@Test
	void aSmallGapInTheHeightsIsGoneOverEvenly() throws Exception {
		List<Double> filled = heights(without(20, 36));

		for (int at = 0; at < filled.size(); at++) {
			assertThat(filled.get(at)).isCloseTo(100 + at, Offset.offset(.02));
		}

		assertThat(CourseFile.of(gpx(without(20, 36))).hasHeights()).as("189 metres").isTrue();
		assertThat(CourseFile.of(gpx(without(20, 39))).hasHeights()).as("222 metres").isFalse();
	}

	/** Neither end has a height to go from or to: it is as high as the nearest that is known. */
	@Test
	void aWatchThatLearnsItsHeightLateIsLevelUntilThen() throws Exception {
		assertThat(heights(without(0, 3)).subList(0, 5)).containsExactly(103.0, 103.0, 103.0, 103.0, 104.0);
		assertThat(heights(without(96, 100)).subList(94, 100)).containsExactly(194.0, 195.0, 195.0, 195.0, 195.0, 195.0);
		assertThat(heights(A_TRACK.replace("<ele>100.00</ele>", "<ele/>")).getFirst()).isEqualTo(101.0);
		assertThat(CourseFile.of(gpx(without(0, 19))).hasHeights()).as("222 metres of it").isFalse();
		assertThat(CourseFile.of(gpx(without(81, 100))).hasHeights()).as("and at the other end").isFalse();
	}

	@Test
	void aGapOverOneAndTheSamePlaceIsAsHighAsWhereItBegan() throws Exception {
		String stood = point("trkpt", 45, 20, 7);

		assertThat(heights("<trk>" + stood + stood.replace("<ele>7.00</ele>", "") + stood + point("trkpt", 45.1, 20, 9) + "</trk>"))
				.containsExactly(7.0, 7.0, 7.0, 9.0);
	}

	/** Some programs write the height of one point in fifteen, and others write noughts. */
	@Test
	void aCourseOfUnknownHeightsIsACourseWithNoProfile() throws Exception {
		for (String track : List.of(north(100, at -> 0), without(20, 90), A_TRACK.replaceAll("<ele>.*?</ele>", ""),
				A_TRACK.replace("<ele>150.00</ele>", "<ele>NaN</ele>").replace("<ele>151.00</ele>", "") + "")) {
			CourseFile file = CourseFile.of(gpx(track));
			CourseMeasured course = CourseMeasured.of(file);

			assertThat(course.lengthM()).isCloseTo(1100, Offset.offset(5.0));

			if (!file.hasHeights()) {
				assertThat(course.ascentM()).isNull();
				assertThat(course.descentM()).isNull();
				assertThat(course.climb()).isNull();
				assertThat(course.line().ele()).isNull();
				assertThat(course.line().lat()).as("a straight road, whatever is known of its height").hasSize(2);
			}
		}

		assertThat(CourseFile.of(gpx(north(100, at -> 0))).hasHeights()).isFalse();
		assertThat(new String(CourseForAWatch.of(CourseFile.of(gpx(without(20, 90))).track(), List.of()), StandardCharsets.UTF_8))
				.contains("<trkpt lat=\"45.002000\" lon=\"20.000000\"></trkpt>", "<ele>119.0</ele>").doesNotContain("NaN");
	}

	@Test
	void aRouteIsACourseWhereThereIsNoTrack() throws Exception {
		assertThat(CourseFile.of(gpx("<rte>" + point("rtept", 45, 20, 1) + point("rtept", 45.1, 20, 2) + "</rte>"))
				.track()).hasSize(2);
	}

	@Test
	void aNameLongerThanTheTableTakesIsCutWhereALetterEnds() throws Exception {
		String one = Character.toString(0x1F3D4);

		assertThat(CourseFile.of(gpx(beside(45, 20, one.repeat(121), "") + beside(45, 20, "č".repeat(120), "") + A_TRACK))
				.beside()).extracting(CourseFile.Beside::name)
				.containsExactly(one.repeat(120), "č".repeat(120));
	}

	@ParameterizedTest
	@CsvSource({"Frissítőpont,aid", "Ellenőrzőpont,control", "Okrepna stanica,aid", "KONTROLA 3,control", "CP2,control",
			"Aid station,aid", "Dom 2 - tea,aid", "Water Source,aid", "'KT 07, Kukov vrh',control", "Checkpoint and water,aid", "Said,other", "Vidikovac,other", "'',other"})
	void whatStandsAtAPointIsGuessedFromItsWords(String words, String kind) {
		assertThat(PointKind.guessedFrom(words).code()).isEqualTo(kind);
	}

	@ParameterizedTest
	@ValueSource(strings = {"Left", "right", "Straight", "Turn", "Uturn", "u-turn", "Turn_left", "Left_slight_at_fork_turn",
			"Sharp Right", "keep-right turn"})
	void aPointAPlannerMarksATurnWithIsNoPlace(String mark) throws Exception {
		assertThat(CourseFile.of(gpx(north(300, at -> 200) + marked("sym", mark))).beside()).isEmpty();
		assertThat(CourseFile.of(gpx(north(300, at -> 200) + marked("type", mark))).beside()).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = {"Leftovers", "Straightaway", "Return", "Nocturne", "Turnpike", "bright"})
	void aWordThatOnlyHoldsOneOfThoseIsAPlace(String word) throws Exception {
		assertThat(CourseFile.of(gpx(north(300, at -> 200) + marked("sym", word))).beside()).hasSize(1);
	}

	/** A turn is marked in a few words; a longer text is something else, whatever it says, and is not searched. */
	@Test
	void aTextLongerThanAnyMarkOfATurnIsNotSearchedForOne() throws Exception {
		String atMost = "x".repeat(CourseFile.A_TURN_AT_MOST - 5) + " left";

		assertThat(CourseFile.of(gpx(north(300, at -> 200) + marked("sym", atMost))).beside()).isEmpty();
		assertThat(CourseFile.of(gpx(north(300, at -> 200) + marked("sym", "x" + atMost))).beside()).hasSize(1);
	}

	/** A megabyte written to make a pattern try every place as the beginning, in each text of a point that is read. */
	@ParameterizedTest
	@CsvSource({"sym,'left ',x", "type,'left ',x", "name,'a   ',x", "cmt,'cp1 ',x", "desc,cp,x"})
	void aMegabyteOfTextIsReadInTime(String element, String again, String after) {
		byte[] file = gpx(north(300, at -> 200)
				+ marked(element, again.repeat((1 << 20) / again.length()) + "\n" + after));

		assertTimeoutPreemptively(Duration.ofSeconds(1),
				() -> CourseMeasured.of(CourseFile.of(file)));
	}

	private static String marked(String element, String text) {
		String named = element.equals("name") ? "" : "<name>Tačka</name>";

		return "<wpt lat=\"45.01\" lon=\"20\">" + named + "<" + element + ">" + text + "</" + element + "></wpt>";
	}

	@Test
	void aKindIsReadByItsCode() {
		assertThat(Stream.of("aid", "control", "other", "AID").map(PointKind::of).map(kind -> kind.orElse(null)))
				.containsExactly(PointKind.AID, PointKind.CONTROL, PointKind.OTHER, null);
	}

	/** Nothing but the course and its points, and the same course when it is read again. */
	@Test
	void theFileForAWatchCarriesTheCourseAndNothingOfWhoMadeIt() throws Exception {
		CourseFile sent = CourseFile.of(planned("light"));
		List<Placed> points = List.of(new Placed("Voda & <čaj>", PointKind.AID, 43.2, 31, 100));
		String written = new String(CourseForAWatch.of(sent.track(), points), StandardCharsets.UTF_8);

		assertThat(written).startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?><gpx xmlns=\"http://www.topografix.com/GPX/1/1\""
						+ " version=\"1.1\" creator=\"BTL\"><wpt lat=\"43.200000\" lon=\"31.000000\">"
						+ "<name>Voda &amp; &lt;čaj&gt;</name><type>aid</type></wpt><trk><trkseg><trkpt lat=\"")
				.doesNotContain("Somebody", "somebody", "2026", "time", "author");

		CourseFile again = CourseFile.of(written.getBytes(StandardCharsets.UTF_8));

		assertThat(again.track()).hasSameSizeAs(sent.track());
		assertThat(CourseMeasured.of(again).lengthM()).isCloseTo(CourseMeasured.of(sent).lengthM(), Offset.offset(5.0));
	}

	@Test
	void aFileForAWatchThatCouldNotBeWrittenIsAFaultAndNeverHalfAFile() throws Exception {
		CourseFile sent = CourseFile.of(planned("light"));
		OutputStream full = new OutputStream() {

			@Override
			public void write(int one) throws IOException {
				throw new IOException("nothing more fits");
			}
		};

		assertThatThrownBy(() -> CourseForAWatch.onto(full, sent.track(), List.of()))
				.isInstanceOf(IllegalStateException.class).hasRootCauseMessage("nothing more fits");
	}
}
