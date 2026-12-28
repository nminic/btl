package com.btl.portal.domain.course;

import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** WHAT PIECE OF THE EARTH ONE PICTURE SHOWS ({@link Frame}). The page puts the line over it by the same two sentences. */
class FrameTest {

	private static final Offset<Double> A_HUNDREDTH = Offset.offset(.01);

	private static final Box A_COURSE = Box.at(43.16, 31.01).and(Box.at(43.22, 31.13));

	@ParameterizedTest
	@EnumSource(Frame.Size.class)
	void theCourseIsInTheMiddleAndTheEmptyEdgeIsKeptOnTheTighterSide(Frame.Size size) {
		boolean wide = size == Frame.Size.WIDE;
		Frame frame = Frame.around(A_COURSE, size);
		double left = frame.x(A_COURSE.west());
		double top = frame.y(A_COURSE.north());

		assertThat(size.width - frame.x(A_COURSE.east())).isCloseTo(left, A_HUNDREDTH);
		assertThat(size.height - frame.y(A_COURSE.south())).isCloseTo(top, A_HUNDREDTH);
		assertThat(Math.min(left - (wide ? 46 : 24), top - (wide ? 40 : 26))).isCloseTo(0, A_HUNDREDTH);
	}

	@Test
	void aPixelIsAsLongOneWayAsTheOther() {
		for (Box course : List.of(A_COURSE, Box.at(45, 20).and(Box.at(45.3, 20.001)), Box.at(45, 20).and(Box.at(45.001, 20.3)))) {
			Frame frame = Frame.around(course, Frame.Size.WIDE);
			double lat = course.middleLat();

			assertThat(OnTheEllipsoid.flat(lat, frame.lon(0), lat, frame.lon(1)))
					.isCloseTo(frame.metresPerPixel(), Offset.offset(.001));
			assertThat(OnTheEllipsoid.flat(frame.lat(235), 20, frame.lat(236), 20))
					.isCloseTo(frame.metresPerPixel(), Offset.offset(.001));
		}
	}

	@ParameterizedTest
	@CsvSource({"45.5, 20.5, true", "45, 20, true", "46, 21, true", "44.9, 20.5, false", "46.1, 20.5, false",
			"45.5, 19.9, false", "45.5, 21.1, false"})
	void aBoxHoldsWhatIsWithinItsFourSides(double lat, double lon, boolean held) {
		Box box = new Box(20, 45, 21, 46);

		assertThat(box.holds(lat, lon)).isEqualTo(held);
		assertThat(box.meets(Box.at(lat, lon))).isEqualTo(held);
	}

	@Test
	void aPlaceComesBackFromWhereItIsDrawn() {
		Frame frame = Frame.around(A_COURSE, Frame.Size.NARROW);

		assertThat(frame.lat(frame.y(43.19))).isCloseTo(43.19, Offset.offset(1e-9));
		assertThat(frame.lon(frame.x(31.05))).isCloseTo(31.05, Offset.offset(1e-9));
		assertThat(frame.x(frame.ground().west())).isZero();
		assertThat(frame.y(frame.ground().north())).isZero();
	}

	@Test
	void aCourseRoundOneFieldIsNotDrawnFromNearerThanTheGroundIsKnown() {
		assertThat(Frame.around(Box.at(45, 20), Frame.Size.WIDE).metresPerPixel()).isEqualTo(1.5);
	}
}
