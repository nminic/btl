package com.btl.portal.domain.course;

import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.geom.Path2D;
import java.awt.geom.PathIterator;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.DoubleBinaryOperator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** HOW HIGH THE GROUND IS ({@link Heights}), how it is kept ({@link Field}), and the lines of one height ({@link Contours}). */
class HeightsTest {

	/** It rises one way otherwise than the other, so a tile put down turned or in another's place is another height. */
	private static final DoubleBinaryOperator A_SLOPE = (lat, lon) -> 500 + (lat - 46) * 1000 + (lon - 18) * 300;

	/** By OpenStreetMap: „Gyetyános-hegy", 220 metres. */
	@Test
	void aRealTileIsAsHighAsTheMapSaysOfThePeakOnIt() throws Exception {
		BufferedImage real = ImageIO.read(new ByteArrayInputStream(Grounds.realTile()));
		Heights heights = Heights.of(Box.at(46.3546683, 18.6419087), tile -> {
			assertThat(tile).isEqualTo(new Heights.Tile(13, 4520, 2902));
			return real;
		});

		assertThat(heights.at(46.3546683, 18.6419087)).isCloseTo(220, Offset.offset(6f));
	}

	@Test
	void everyTileLiesInItsOwnPlace() throws Exception {
		Box over = Box.at(46.27, 18.55).and(Box.at(46.37, 18.74));
		assertThat(Heights.over(over)).hasSizeGreaterThan(8).allMatch(tile -> tile.zoom() == 13);
		Heights heights = Grounds.heights(over, A_SLOPE);

		for (double[] at : new double[][] {{46.28, 18.56}, {46.28, 18.73}, {46.36, 18.56}, {46.36, 18.73}, {46.32, 18.64}}) {
			assertThat(heights.at(at[0], at[1])).isCloseTo((float) A_SLOPE.applyAsDouble(at[0], at[1]), Offset.offset(.2f));
		}
	}

	@Test
	void aGroundAcrossACountyTakesItsHeightsFromFarther() {
		List<Heights.Tile> tiles = Heights.over(Box.at(43.5, 19).and(Box.at(45, 20.5)));

		assertThat(tiles.size()).isBetween(Heights.TILES_AT_MOST / 4, Heights.TILES_AT_MOST);
		assertThat(tiles.getFirst().zoom()).isEqualTo(10);
	}

	@Test
	void aTileOfAnotherSizeIsNoTile() {
		for (int[] size : new int[][] {{255, 256}, {256, 512}}) {
			assertThatThrownBy(() -> Heights.of(Box.at(46, 18),
					tile -> new BufferedImage(size[0], size[1], BufferedImage.TYPE_INT_RGB)))
					.isInstanceOf(IOException.class).hasMessage("a tile of " + size[0] + " by " + size[1]);
		}
	}

	private static Field field(int width, int height, DoubleBinaryOperator value) {
		Field field = new Field(width, height);

		for (int y = 0; y < height; y++) {
			for (int x = 0; x < width; x++) {
				field.set(x, y, (float) value.applyAsDouble(x, y));
			}
		}

		return field;
	}

	@Test
	void aPlaceIsAsHighAsTheFourRoundItAndPastTheEdgeAsTheEdge() {
		Field slope = field(4, 3, (x, y) -> 10 * x + y);

		assertThat(slope.between(1.25, .5)).isEqualTo(13f);
		assertThat(slope.between(-5, 1)).isEqualTo(1f);
		assertThat(slope.between(9, 9)).isEqualTo(32f);
	}

	@Test
	void softeningTakesAStepApartAndLeavesTheHeightItself() {
		Field step = field(40, 40, (x, y) -> x < 20 ? 0 : 100).softened(2);

		assertThat(step.get(0, 5)).isCloseTo(0, Offset.offset(.01f));
		assertThat(step.get(39, 5)).isCloseTo(100, Offset.offset(.01f));
		assertThat(step.get(19, 5) + step.get(20, 5)).isCloseTo(100, Offset.offset(.01f));
		assertThat(step.get(19, 5)).isBetween(35f, 45f);
		assertThat(field(40, 40, (x, y) -> y < 20 ? 0 : 100).softened(2).get(5, 19)).isCloseTo(step.get(19, 5),
				Offset.offset(.01f));
	}

	@Test
	void halfOfAFieldIsEverySecondPlaceOfIt() {
		Field half = field(5, 4, (x, y) -> 10 * x + y).halved();

		assertThat(new int[] {half.width, half.height}).containsExactly(3, 2);
		assertThat(half.get(2, 1)).isEqualTo(42f);
	}

	/** Each line as its points, and a null at its end where it is a ring. */
	private static List<List<double[]>> lines(Path2D path) {
		List<List<double[]>> lines = new ArrayList<>();
		double[] at = new double[6];

		for (PathIterator each = path.getPathIterator(null); !each.isDone(); each.next()) {
			int kind = each.currentSegment(at);

			if (kind == PathIterator.SEG_MOVETO) {
				lines.add(new ArrayList<>());
			}

			lines.getLast().add(kind == PathIterator.SEG_CLOSE ? null : new double[] {at[0], at[1]});
		}

		return lines;
	}

	@Test
	void aRoundHillHasOneClosedLineAtOneHeight() {
		List<List<double[]>> lines = lines(Contours.at(field(61, 61, (x, y) -> 100 - Math.hypot(x - 30, y - 30)), 80, 2, 5));

		assertThat(lines).hasSize(1);
		assertThat(lines.getFirst().getLast()).as("a ring is closed").isNull();
		assertThat(lines.getFirst().subList(0, lines.getFirst().size() - 1)).hasSizeGreaterThan(100)
				.allSatisfy(point -> assertThat(Math.hypot(point[0] - 65, point[1] - 65)).isCloseTo(40, Offset.offset(.3)));
	}

	@Test
	void aSlopeHasOneOpenLineFromEdgeToEdgeWhicheverWayItRises() {
		for (DoubleBinaryOperator slope : List.<DoubleBinaryOperator>of((x, y) -> x, (x, y) -> y, (x, y) -> 29 - x,
				(x, y) -> 29 - y)) {
			List<List<double[]>> lines = lines(Contours.at(field(30, 30, slope), 14.5, 1, 0));

			assertThat(lines).hasSize(1);
			assertThat(lines.getFirst()).hasSize(30).doesNotContainNull();
		}
	}

	/** Two hills that touch at a corner: the line of each is its own, whichever two of the four corners are the high ones. */
	@Test
	void whereTwoHillsTouchAtACornerEachKeepsItsLine() {
		for (boolean turned : new boolean[] {false, true}) {
			List<List<double[]>> lines = lines(Contours.at(
					field(40, 40, (x, y) -> (turned ? 39 - x : x) < 20 == y < 20 ? 10 : 0), 5, 1, 0));

			assertThat(lines).hasSize(2).allSatisfy(line -> assertThat(line).hasSizeGreaterThan(35).doesNotContainNull());
		}
	}

	@Test
	void aBumpHasNoLine() {
		assertThat(lines(Contours.at(field(20, 20, (x, y) -> Math.hypot(x - 10, y - 10) < 1.5 ? 10 : 0), 5, 1, 0))).isEmpty();
	}
}
