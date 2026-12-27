package com.btl.portal.domain.course;

import com.btl.portal.domain.course.CourseMeasured.Climb;
import com.btl.portal.domain.course.CourseMeasured.Line;
import com.btl.portal.domain.course.CourseMeasured.Placed;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Arrays;
import java.util.function.IntToDoubleFunction;

import static com.btl.portal.domain.course.Courses.beside;
import static com.btl.portal.domain.course.Courses.gpx;
import static com.btl.portal.domain.course.Courses.north;
import static com.btl.portal.domain.course.Courses.planned;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * What is read off a course. The numbers of the three planned files were measured by the program the accepted drawing was
 * measured with ({@code btl-produkt/predlozi/gpx-staze/kako-se-meri.py}), another one in another language.
 */
class CourseMeasuredTest {

	private static CourseMeasured measured(byte[] file) throws NotACourse {
		return CourseMeasured.of(CourseFile.of(file));
	}

	private static CourseMeasured of(int points, IntToDoubleFunction height) throws NotACourse {
		return measured(gpx(north(points, height)));
	}

	@ParameterizedTest
	@CsvSource({"light,8.360,179,200", "thirty,32.490,817,816", "marathon,42.660,1052,1051"})
	void thePlannedCoursesMeasureAsTheOtherProgramSays(String name, double km, int up, int down) throws Exception {
		CourseMeasured course = measured(planned(name));

		assertThat(course.lengthM() / 1000).isCloseTo(km, Offset.offset(0.001));
		assertThat(new int[] {course.ascentM(), course.descentM()}).containsExactly(up, down);
	}

	/** +108 m from 10,8 to 12,1 by the program of the drawing, in kilometres of 42,7; the kinds in the order of the file. */
	@Test
	void theMarathonIsReadAsTheOtherProgramReadsIt() throws Exception {
		CourseMeasured course = measured(planned("marathon"));
		double drawn = 42.7 / course.lengthM();

		assertThat(course.climb().gainM()).isEqualTo(108);
		assertThat(course.climb().fromM() * drawn).isCloseTo(10.8, Offset.offset(0.05));
		assertThat(course.climb().toM() * drawn).isCloseTo(12.1, Offset.offset(0.05));
		assertThat(course.apartM()).isLessThan(50);
		assertThat(course.points()).first().isEqualTo(new Placed("Jozina čuka", PointKind.CONTROL, 43.211495, 31.023272,
				course.points().getFirst().alongM()));
		assertThat(course.points()).extracting(Placed::kind).containsExactly(PointKind.CONTROL, PointKind.CONTROL,
				PointKind.AID, PointKind.AID, PointKind.CONTROL, PointKind.AID, PointKind.CONTROL, PointKind.CONTROL,
				PointKind.AID, PointKind.AID, PointKind.CONTROL);
		assertThat(course.points()).extracting(Placed::alongM).isSorted();
	}

	/**
	 * The kept line is the course with fewer points: it begins and ends where the course does, it is two thirds of the
	 * points or less, and no point of the course is more than the four metres off it.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"light", "thirty", "marathon"})
	void theLineIsTheCourseWithFewerPoints(String name) throws Exception {
		CourseFile file = CourseFile.of(planned(name));
		CourseMeasured course = CourseMeasured.of(file);
		Line line = course.line();
		int last = line.lat().length - 1;

		assertThat(line.lat().length).isLessThan(file.track().size() * 2 / 3);
		assertThat(line.lat()[0]).isEqualTo((int) Math.round(file.track().getFirst().lat() * 1e5));
		assertThat(line.lon()[last]).isEqualTo((int) Math.round(file.track().getLast().lon() * 1e5));
		assertThat(line.along()[last]).isEqualTo((int) Math.round(course.lengthM()));

		for (CoursePoint point : file.track()) {
			double nearest = Double.POSITIVE_INFINITY;

			for (int at = 0; at < last; at++) {
				nearest = Math.min(nearest, offTheLine(line, at, point));
			}

			/* four metres, and what rounding to the hundred thousandth of a degree and to the metre adds */
			assertThat(nearest).isLessThan(5.2);
		}
	}

	private static double offTheLine(Line line, int at, CoursePoint point) {
		double east = 111_320 * Math.cos(Math.toRadians(point.lat())) / 1e5;
		double north = 111_170 / 1e5;
		double x = (line.lon()[at + 1] - line.lon()[at]) * east;
		double y = (line.lat()[at + 1] - line.lat()[at]) * north;
		double toX = (point.lon() * 1e5 - line.lon()[at]) * east;
		double toY = (point.lat() * 1e5 - line.lat()[at]) * north;
		double part = Math.clamp((toX * x + toY * y) / Math.max(1e-9, x * x + y * y), 0, 1);

		return Math.hypot(toX - part * x, toY - part * y);
	}

	/** A straight road is two points; a hill on it keeps its top, because a height is off as well as a place. */
	@Test
	void aHillOnAStraightRoadIsKept() throws Exception {
		assertThat(of(101, at -> 100).line().ele()).containsExactly(100, 100);
		assertThat(of(101, at -> 100 + (at <= 50 ? at : 100 - at)).line().ele()).containsExactly(100, 150, 100);
		assertThat(of(101, at -> 100 + (at == 50 ? 1.9 : 0)).line().ele()).containsExactly(100, 100);
	}

	@Test
	void aRiseOfTwoMetresCountsAndOneUnderItIsNoise() throws Exception {
		CourseMeasured noise = of(101, at -> 100 + (at % 2) * 1.9);
		CourseMeasured steps = of(101, at -> 100 + (at % 2) * 2);

		assertThat(new int[] {noise.ascentM(), noise.descentM()}).containsExactly(0, 0);
		assertThat(new int[] {steps.ascentM(), steps.descentM()}).containsExactly(100, 100);
	}

	@Test
	void theLongestClimbIsTheHighestBetweenTwoRealDescents() throws Exception {
		assertThat(of(101, at -> 100).climb()).isNull();
		assertThat(of(101, at -> 300 - at).climb()).isNull();
		assertThat(of(12, at -> 100 + at).climb()).isNull();
		/* down before it goes up: the climb begins at the bottom and not at the start */
		assertGain(of(101, at -> at < 20 ? 100 - at / 2.0 : 90 + (at - 20)), 80, 20, 100);
		/* a dip of eleven metres does not end it, one of twelve does */
		assertGain(of(101, at -> at <= 50 ? 100 + at : at <= 61 ? 200 - at : at + 78), 78, 0, 100);
		assertGain(of(101, at -> at <= 50 ? 100 + at : at <= 62 ? 200 - at : at + 76), 50, 0, 50);
		/* the higher of two, wherever it stands; and the first of two that are the same */
		assertGain(of(121, at -> at <= 20 ? 100 + at : at <= 60 ? 140 - at : at <= 100 ? 20 + at : 220 - at), 40, 60, 100);
		assertGain(of(121, at -> at <= 20 ? 100 + at : at <= 40 ? 140 - at : at <= 60 ? 60 + at : 180 - at), 20, 0, 20);
	}

	/** A point of {@link Courses#north} is 11,1 metres from the next, and a little more where the ground rises. */
	private static void assertGain(CourseMeasured course, int gain, int from, int to) {
		Climb climb = course.climb();

		assertThat(climb.gainM()).isEqualTo(gain);
		assertThat(climb.fromM() / 11.15).isCloseTo(from, Offset.offset(0.8));
		assertThat(climb.toM() / 11.15).isCloseTo(to, Offset.offset(0.8));
	}

	/**
	 * Out two kilometres and back by the same road: a point beside it is passed twice, and the order of the file says which
	 * time is meant.
	 */
	@Test
	void aPointStandsWhereTheCourseComesByItInTheOrderOfTheFile() throws Exception {
		StringBuilder there = new StringBuilder("<trk>");

		for (int at = 0; at <= 400; at++) {
			there.append(Courses.point("trkpt", 45 + (at <= 200 ? at : 400 - at) * 0.0001, 20, 100));
		}

		CourseMeasured course = measured(gpx(beside(45.005, 20.0001, "A", "") + beside(45.015, 20.0001, "B", "")
				+ beside(45.005, 20.0001, "A again", "") + beside(45.005, 20.005, "Off the road", "")
				+ beside(45.005, 20.02, "In the next town", "") + there + "</trk>"));

		assertThat(course.points()).extracting(Placed::name).containsExactly("A", "B", "A again", "Off the road");
		assertThat(course.points()).extracting(Placed::alongM).satisfiesExactly(
				a -> assertThat(a).isCloseTo(556, Offset.offset(2)), b -> assertThat(b).isCloseTo(1667, Offset.offset(2)),
				again -> assertThat(again).isCloseTo(3890, Offset.offset(3)),
				off -> assertThat(off).isCloseTo(556, Offset.offset(2)));
	}

	/** A road with a point repeated on it, as a watch that stood still writes, is the same road. */
	@Test
	void standingStillChangesNothing() throws Exception {
		String track = north(101, at -> 100 + at / 10.0);
		CourseMeasured once = measured(gpx(track));
		CourseMeasured stood = measured(gpx(track.replace("</trkseg>",
				Courses.point("trkpt", 45.01, 20, 110) + Courses.point("trkpt", 45.01, 20, 110) + "</trkseg>")
				+ beside(45.01, 20, "Cilj", "")));

		assertThat(stood.lengthM()).isCloseTo(once.lengthM(), Offset.offset(0.01));
		assertThat(Arrays.stream(stood.line().along()).max()).isEqualTo(Arrays.stream(once.line().along()).max());
		assertThat(stood.points().getFirst().alongM()).isEqualTo((int) Math.round(once.lengthM()));
	}
}
