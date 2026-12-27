package com.btl.portal.domain.course;

import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.util.function.DoubleBinaryOperator;

import static com.btl.portal.domain.course.Grounds.area;
import static com.btl.portal.domain.course.Grounds.around;
import static com.btl.portal.domain.course.Grounds.ground;
import static com.btl.portal.domain.course.Grounds.way;
import static org.assertj.core.api.Assertions.assertThat;

/** THE GROUND AS IT IS DRAWN ({@link MapPicture}): measured where a thing is and where it is not. */
class MapPictureTest {

	private static final DoubleBinaryOperator FLAT = (lat, lon) -> 105;

	/** Some four kilometres by three: near enough for everything there is. */
	private static final Box NEAR = Box.at(46.30, 18.60).and(Box.at(46.33, 18.65));

	private static Frame frame(Box around) {
		return Frame.around(around, Frame.Size.WIDE);
	}

	private static BufferedImage drawn(Frame frame, Ground ground, DoubleBinaryOperator height) throws Exception {
		return MapPicture.of(frame, ground, Grounds.heights(frame.ground(), height));
	}

	private static int[] at(BufferedImage picture, Frame frame, double lat, double lon) {
		return dot(picture, (int) (frame.x(lon) * MapPicture.DENSITY), (int) (frame.y(lat) * MapPicture.DENSITY));
	}

	private static int[] dot(BufferedImage picture, int x, int y) {
		int colour = picture.getRGB(x, y);

		return new int[] {colour >> 16 & 255, colour >> 8 & 255, colour & 255};
	}

	private static double brightness(BufferedImage picture, int fromX, int fromY, int toX, int toY) {
		double sum = 0;

		for (int y = fromY; y < toY; y++) {
			for (int x = fromX; x < toX; x++) {
				int[] dot = dot(picture, x, y);
				sum += dot[0] + dot[1] + dot[2];
			}
		}

		return sum / (toX - fromX) / (toY - fromY);
	}

	/** How many dots of the two are not the same. */
	private static int changed(BufferedImage one, BufferedImage other) {
		int changed = 0;

		for (int y = 0; y < one.getHeight(); y++) {
			for (int x = 0; x < one.getWidth(); x++) {
				changed += one.getRGB(x, y) == other.getRGB(x, y) ? 0 : 1;
			}
		}

		return changed;
	}

	@Test
	void everythingLiesWhereItIsInTheColourOfTheDrawing() throws Exception {
		Frame frame = frame(NEAR);
		BufferedImage picture = drawn(frame, ground(way("natural=water", around(46.300, 18.600, 46.305, 18.610)),
				area("landuse=forest", around(46.310, 18.600, 46.320, 18.620)),
				way("landuse=residential", around(46.310, 18.630, 46.320, 18.650)),
				way("landuse=vineyard", around(46.322, 18.600, 46.330, 18.620)),
				way("highway=primary", 46.307, 18.60, 46.307, 18.65)), FLAT);
		int[] bare = at(picture, frame, 46.302, 18.640);

		assertThat(at(picture, frame, 46.3025, 18.605)).containsExactly(0x2a, 0x68, 0xad);
		assertThat(at(picture, frame, 46.307, 18.625)).containsExactly(0x70, 0x83, 0xa6);
		/* a quarter of the green of a wood over the bare ground, an eighth of the grey of a town */
		assertThat(at(picture, frame, 46.315, 18.610)[1] - bare[1]).isCloseTo((int) (.25 * (0x6b - bare[1])), Offset.offset(1));
		assertThat(at(picture, frame, 46.315, 18.640)[0] - bare[0]).isCloseTo((int) (.13 * (0x8f - bare[0])), Offset.offset(1));

		int left = (int) (frame.x(18.605) * MapPicture.DENSITY);
		int top = (int) (frame.y(46.328) * MapPicture.DENSITY);
		assertThat(brightness(picture, left, top, left + 140, top + 140))
				.as("dots of vines").isBetween(bare[0] + bare[1] + bare[2] + 2.0, bare[0] + bare[1] + bare[2] + 30.0);
	}

	/** The light comes from the north-west: of a round hill, that side is the bright one. */
	@Test
	void theGroundShowsItsShapeInTheLight() throws Exception {
		Frame frame = frame(NEAR);
		BufferedImage picture = drawn(frame, ground(),
				(lat, lon) -> 100 + 200 * Math.exp(-(Math.pow((lat - 46.315) * 111, 2) + Math.pow((lon - 18.625) * 77, 2))));
		int x = picture.getWidth() / 2;
		int y = picture.getHeight() / 2;
		int far = (int) (700 / frame.metresPerPixel() * MapPicture.DENSITY * .7);
		double lit = brightness(picture, x - far - 30, y - far - 30, x - far + 30, y - far + 30);
		double shaded = brightness(picture, x + far - 30, y + far - 30, x + far + 30, y + far + 30);

		assertThat(lit).isGreaterThan(shaded * 1.5);
		assertThat(brightness(picture, x - far - 30, y + far - 30, x - far + 30, y + far + 30)).isBetween(shaded, lit);
	}

	/** A plain is not made into a mountain: with nothing to show, every dot of it is the same. */
	@Test
	void aPlainIsOneShade() throws Exception {
		BufferedImage picture = drawn(frame(NEAR), ground(), FLAT);
		int one = picture.getRGB(0, 0);

		assertThat(picture.getWidth()).isEqualTo(frame(NEAR).size().width * 2);
		assertThat(picture.getHeight()).isEqualTo(frame(NEAR).size().height * 2);
		assertThat(java.util.Arrays.stream(picture.getRGB(0, 0, picture.getWidth(), picture.getHeight(), null, 0,
				picture.getWidth())).allMatch(dot -> dot == one)).isTrue();
	}

	/** OpenStreetMap has no area for the sea, so it is where the ground is at nought or under it. */
	@Test
	void theSeaIsWaterAndHasNoLinesOfItsDepth() throws Exception {
		Frame frame = frame(NEAR);
		BufferedImage picture = drawn(frame, ground(), (lat, lon) -> lon < 18.62 ? (lon - 18.62) * 10_000 - 5 : 9);
		int left = (int) (frame.x(18.6195) * MapPicture.DENSITY);

		for (int x = 0; x < left; x++) {
			assertThat(dot(picture, x, picture.getHeight() / 2)).containsExactly(0x2a, 0x68, 0xad);
		}

		assertThat(at(picture, frame, 46.315, 18.64)[2]).as("a shore nine metres high").isLessThan(60);
	}

	/** What there is no room for is left out: tracks and lanes across a county, streams across a country. */
	@ParameterizedTest
	@CsvSource({"highway=track,.03,true", "highway=track,.15,true", "highway=track,.17,false", "highway=residential,.15,true",
			"highway=residential,.17,false", "waterway=stream,.3,true", "waterway=stream,.33,false", "waterway=river,.9,true",
			"railway=rail,.9,true", "highway=secondary,.03,true", "highway=secondary,.9,true", "highway=primary,.9,true"})
	void theFartherItIsSeenFromTheLessIsOnIt(String tag, double degrees, boolean isDrawn) throws Exception {
		Frame frame = frame(Box.at(46, 18).and(Box.at(46 + degrees, 18 + degrees)));
		double middle = 46 + degrees / 2;

		assertThat(changed(drawn(frame, ground(), FLAT),
				drawn(frame, ground(way(tag, middle, 18, middle, 18 + degrees)), FLAT)) > 0).isEqualTo(isDrawn);
	}

	@Test
	void whatLiesPastTheEdgeIsNotDrawn() throws Exception {
		Frame frame = frame(NEAR);

		assertThat(changed(drawn(frame, ground(), FLAT), drawn(frame, ground(way("natural=water", around(47, 19, 47.1, 19.1)),
				way("highway=primary", 47, 19, 47.1, 19.1)), FLAT))).isZero();
	}

	/** Down the middle of a slope that rises eastward: each crossing of a line of one height is a rise and a fall of the light. */
	private static int lines(double metresFromWestToEast, double degrees) throws Exception {
		Frame frame = frame(Box.at(46, 18).and(Box.at(46 + degrees * .7, 18 + degrees)));
		double west = frame.ground().west();
		double wide = frame.ground().east() - west;
		BufferedImage picture = drawn(frame, ground(), (lat, lon) -> 1000.5 + metresFromWestToEast * (lon - west) / wide);
		int y = picture.getHeight() / 2;
		int lines = 0;

		for (int x = 8; x < picture.getWidth() - 8; x++) {
			int here = dot(picture, x, y)[2];
			boolean isATop = here > dot(picture, x - 6, y)[2] + 3 && here > dot(picture, x + 6, y)[2] + 3;
			lines += isATop && here >= dot(picture, x - 1, y)[2] && here > dot(picture, x + 1, y)[2] ? 1 : 0;
		}

		return lines;
	}

	@Test
	void aSlopeHasALineForEveryTenMetresOrForAsManyAsThereIsRoomFor() throws Exception {
		assertThat(lines(100, .05)).as("every ten metres").isBetween(9, 11);
		assertThat(lines(500, .05)).as("every twenty").isBetween(23, 27);
		assertThat(lines(500, .4)).as("from afar every second of them").isBetween(11, 15);
		assertThat(lines(7000, .4)).as("a wall: every two hundred and no less").isBetween(14, 20);
	}

	@Test
	void itIsWrittenAsAPictureEveryBrowserOpens() throws Exception {
		Ground real = Ground.of(new ByteArrayInputStream(Grounds.real()), new tools.jackson.databind.ObjectMapper());
		BufferedImage picture = MapPicture.of(Frame.around(NEAR, Frame.Size.NARROW), real,
				Grounds.heights(Frame.around(NEAR, Frame.Size.NARROW).ground(), (lat, lon) -> 100 + (lat - 46.3) * 3000));
		byte[] written = MapPicture.written(picture);
		BufferedImage read = ImageIO.read(new ByteArrayInputStream(written));

		assertThat(written).startsWith(0xff, 0xd8, 0xff).hasSizeBetween(5_000, 100_000);
		assertThat(new int[] {read.getWidth(), read.getHeight()})
				.containsExactly(Frame.Size.NARROW.width * 2, Frame.Size.NARROW.height * 2);
		assertThat(brightness(read, 0, 0, read.getWidth(), read.getHeight()))
				.isCloseTo(brightness(picture, 0, 0, picture.getWidth(), picture.getHeight()), Offset.offset(3.0));
	}
}
