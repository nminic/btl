package com.btl.portal.domain.course;

import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static com.btl.portal.domain.course.Grounds.area;
import static com.btl.portal.domain.course.Grounds.around;
import static com.btl.portal.domain.course.Grounds.ground;
import static com.btl.portal.domain.course.Grounds.node;
import static com.btl.portal.domain.course.Grounds.way;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** WHAT IS ASKED OF OPENSTREETMAP AND WHAT IS READ FROM ITS ANSWER ({@link Ground}), and the names on it. */
class GroundTest {

	private static final double[] A_LINE = {46.30, 18.60, 46.31, 18.62};

	@Test
	void aPieceOfARealAnswerIsReadToItsEnd() throws Exception {
		Ground ground = Ground.of(new ByteArrayInputStream(Grounds.real()), new ObjectMapper());

		assertThat(ground.shapes).extracting(Ground.Shape::kind).contains(Ground.Kind.WOOD, Ground.Kind.VINEYARD,
				Ground.Kind.WATER, Ground.Kind.STREAM, Ground.Kind.TRACK, Ground.Kind.SMALL_ROAD, Ground.Kind.MAIN_ROAD);
		assertThat(ground.shapes).allSatisfy(shape -> assertThat(shape.lines()).isNotEmpty());
		assertThat(ground.named).extracting(Ground.Named::name).contains("Szekszárd", "Gyetyános-hegy");
		/* a wood in pieces is one ring that closes, as the map has it */
		assertThat(ground.shapes.stream().filter(shape -> shape.kind() == Ground.Kind.WOOD).flatMap(shape -> shape.lines().stream()))
				.isNotEmpty().allSatisfy(ring -> assertThat(new double[] {ring[ring.length - 2], ring[ring.length - 1]})
						.containsExactly(ring[0], ring[1]));
	}

	@ParameterizedTest
	@CsvSource({"landuse=forest,WOOD", "natural=wood,WOOD", "natural=water,WATER", "landuse=vineyard,VINEYARD",
			"landuse=residential,TOWN", "highway=motorway,MAIN_ROAD", "highway=trunk,MAIN_ROAD", "highway=primary,MAIN_ROAD",
			"highway=secondary,ROAD", "highway=tertiary,ROAD", "highway=track,TRACK", "highway=path,TRACK",
			"highway=unclassified,SMALL_ROAD", "highway=residential,SMALL_ROAD", "highway=living_street,SMALL_ROAD",
			"waterway=stream,STREAM", "waterway=river,RIVER", "waterway=canal,RIVER", "railway=rail,RAILWAY"})
	void whatALineIsIsSaidByItsMark(String tag, Ground.Kind kind) throws Exception {
		Ground.Shape shape = ground(way(tag, A_LINE)).shapes.getFirst();

		assertThat(shape.kind()).isEqualTo(kind);
		assertThat(shape.lines()).containsExactly(A_LINE);
		assertThat(shape.around()).isEqualTo(new Box(18.60, 46.30, 18.62, 46.31));
	}

	@Test
	void aLineOfNoKnownMarkIsLeftOut() throws Exception {
		assertThat(ground(way("power=line", A_LINE)).shapes).isEmpty();
	}

	/** Four pieces of two rings, one of them written the other way round and another out of turn, and a hole. */
	@Test
	void anAreaIsPutTogetherOutOfItsPieces() throws Exception {
		Ground.Shape wood = ground(area("landuse=forest", new double[] {46.0, 18.0, 46.0, 18.3},
				around(46.1, 18.1, 46.2, 18.2),
				new double[] {46.3, 18.0, 46.3, 18.3, 46.0, 18.3},
				new double[] {46.3, 18.0, 46.0, 18.0}, new double[] {46.5, 18.5})).shapes.getFirst();

		assertThat(wood.lines()).hasSize(2).allSatisfy(ring -> {
			assertThat(ring).hasSize(10);
			assertThat(new double[] {ring[8], ring[9]}).containsExactly(ring[0], ring[1]);
		});
		assertThat(wood.lines()).flatExtracting(ring -> List.of(ring[2], ring[3], ring[4], ring[5], ring[6], ring[7]))
				.as("each goes round, corner after corner")
				.containsExactly(46.0, 18.0, 46.0, 18.3, 46.3, 18.3, 46.1, 18.2, 46.2, 18.2, 46.2, 18.1);
		assertThat(wood.around()).isEqualTo(new Box(18.0, 46.0, 18.3, 46.3));
	}

	@Test
	void anAreaWithAPieceMissingIsLeftAsFarAsItGoes() throws Exception {
		Ground.Shape wood = ground(area("natural=wood", new double[] {46.0, 18.0, 46.0, 18.3},
				new double[] {46.0, 18.3, 46.3, 18.3}, new double[] {47.0, 19.0, 47.1, 19.0})).shapes.getFirst();

		assertThat(wood.lines()).extracting(ring -> ring.length).containsExactly(4, 4, 4);
	}

	@ParameterizedTest
	@ValueSource(strings = {"<html>too many requests</html>", "{\"elements\":[{\"type\":\"way\"", "{\"version\":0.6}",
			"{\"elements\":{}}", ""})
	void whatIsNoAnswerIsRefused(String answer) {
		assertThatThrownBy(() -> read(answer)).isInstanceOf(IOException.class);
	}

	/** The service answers „200" and a whole document also when its time ran out in the middle, and says so after the rest. */
	@Test
	void anAnswerThatSaysItWasBrokenOffIsRefused() {
		assertThatThrownBy(() -> read("{\"elements\":[" + way("natural=wood", A_LINE)
				+ "],\"remark\":\"runtime error: Query timed out\"}")).hasMessage("the ground is not whole");
	}

	private static void read(String answer) throws IOException {
		Ground.of(new ByteArrayInputStream(answer.getBytes(StandardCharsets.UTF_8)), new ObjectMapper());
	}

	@ParameterizedTest
	@CsvSource(nullValues = "none", value = {"245,245", "245.6,245", "'245,6',245", "245 m,245", "245m,245", "oko 245,none",
			"99999,none", "-3,none", "'',none"})
	void theHeightOfAHillIsReadWhereItIsANumberOfMetres(String written, Integer read) throws Exception {
		assertThat(ground(node(46.3, 18.6, "natural=peak", "name=Brdo", "ele=" + written)).named)
				.containsExactly(new Ground.Named("peak", "Brdo", 46.3, 18.6, read));
	}

	@Test
	void theQuestionIsOfTheGroundRoundedOutwardAndOfWhatThatMuchGroundMayCarry() {
		Box ground = new Box(31.0261, 43.1201, 31.2019, 43.2199);

		assertThat(Ground.Detail.of(ground)).containsExactly(Ground.Detail.EVERYTHING, Ground.Detail.NO_TRACKS,
				Ground.Detail.THE_LEAST);
		assertThat(Ground.asked(ground, Ground.Detail.EVERYTHING)).startsWith("[out:json]")
				.contains("[bbox:43.12,31.02,43.22,31.21]").contains("|track|path)").contains("river|canal|stream")
				/* „tags" leaves the pieces of an area out, and every wood of more than one piece would be missing */
				.endsWith("(relation[type=multipolygon][natural=water];relation[type=multipolygon][landuse=residential];"
						+ "relation[type=multipolygon][natural=wood](if:length()>0);"
						+ "relation[type=multipolygon][landuse~\"^(forest|vineyard)$\"](if:length()>0););out geom qt;");
		assertThat(Ground.asked(ground, Ground.Detail.NO_TRACKS)).doesNotContain("track").contains("unclassified")
				.contains("way[landuse~\"^(forest|vineyard)$\"](if:length()>1000);");
		assertThat(Ground.asked(ground, Ground.Detail.THE_LEAST)).doesNotContain("tertiary").contains("secondary");
	}

	@ParameterizedTest
	@CsvSource({".4,3", ".45,2", ".55,2", ".6,1", "2.1,1", "2.2,0"})
	void moreGroundIsAskedForWithLessOnIt(double degrees, int details) {
		assertThat(Ground.Detail.of(Box.at(45, 20).and(Box.at(45 + degrees, 20 + degrees)))).hasSize(details);
	}

	// NAMES --------------------------------------------------------------------------------------------

	private static List<String> names(String... tags) throws Exception {
		return ground(node(46.3, 18.6, tags)).named.stream().map(Ground.Named::name).toList();
	}

	@Test
	void aNameIsWrittenInLatinLettersOrNotAtAll() throws Exception {
		assertThat(names("name=Kerék-hegy (245)", "name:en=Wheel Hill")).containsExactly("Kerék-hegy (245)");
		assertThat(names("name=Нови Сад", "name:sr-Latn=Novi Sad!", "name:en=Novi")).containsExactly("Novi Sad!");
		assertThat(names("name=Љубовија Џеп", "name:en=English")).containsExactly("Ljubovija Džep");
		/* Bulgarian has a letter Serbian does not */
		assertThat(names("name=Кюстендил", "name:en=Kyustendil")).containsExactly("Kyustendil");
		assertThat(names("name=Κιλκίς", "int_name=Kilkis", "name:en=Kilkis E")).containsExactly("Kilkis");
		assertThat(names("name=Κιλκίς")).isEmpty();
		assertThat(names("natural=peak")).isEmpty();
	}

	@Test
	void theNamesComeInTheOrderTheyAreGivenRoom() throws Exception {
		int[] near = {4630000, 1860000, 4631000, 1860000};
		int[] far = {4690000, 1890000};
		Ground ground = ground(node(46.301, 18.6, "place=locality", "name=Lokalitet"),
				node(46.35, 18.6, "place=hamlet", "name=Zaselak"), node(46.34, 18.6, "place=isolated_dwelling", "name=Salaš"),
				node(46.32, 18.6, "place=suburb", "name=Kraj"), node(46.33, 18.6, "place=quarter", "name=Četvrt"),
				node(46.36, 18.6, "place=neighbourhood", "name=Komšiluk"),
				node(46.35, 18.6, "natural=peak", "name=Vrh", "ele=245"), node(46.35, 18.6, "place=village", "name=Dalje selo"),
				node(46.31, 18.6, "place=village", "name=Bliže selo"), node(46.899, 18.899, "place=city", "name=Grad"),
				node(46.4, 18.6, "place=town", "name=Varoš"), node(47.5, 18.6, "place=city", "name=Van karte"));
		Box shown = Box.at(46.2, 18.5).and(Box.at(46.95, 18.95));

		assertThat(PlaceByTheWay.of(ground, shown, List.of(near, far))).extracting(PlaceByTheWay::name).containsExactly("Grad",
				"Varoš", "Bliže selo", "Dalje selo", "Vrh", "Kraj", "Četvrt", "Komšiluk", "Salaš", "Zaselak", "Lokalitet");
		assertThat(PlaceByTheWay.of(ground, shown, List.of(near, far))).extracting(PlaceByTheWay::kind).containsExactly("town",
				"town", "village", "village", "peak", "suburb", "suburb", "suburb", "hamlet", "hamlet", "locality");
		assertThat(PlaceByTheWay.of(ground, shown, List.of(near)).get(4)).isEqualTo(
				new PlaceByTheWay("Vrh", "peak", 46.35, 18.6, 245));
	}

	@Test
	void thereAreNoMoreNamesThanThePageHasUseFor() throws Exception {
		String[] many = new String[PlaceByTheWay.AT_MOST + 5];

		for (int at = 0; at < many.length; at++) {
			many[at] = node(46.3 + at * .0001, 18.6, "place=hamlet", "name=Selo " + at);
		}

		assertThat(PlaceByTheWay.of(ground(many), Box.at(46, 18).and(Box.at(47, 19)), List.of(new int[] {4630000, 1860000})))
				.hasSize(PlaceByTheWay.AT_MOST);
	}

	@Test
	void anAreaIsDrawnWithItsHole() throws Exception {
		Ground ground = ground(area("landuse=forest", around(46.30, 18.60, 46.34, 18.68), around(46.31, 18.62, 46.33, 18.66)));
		Frame frame = Frame.around(Box.at(46.30, 18.60).and(Box.at(46.34, 18.68)), Frame.Size.WIDE);
		var drawn = Ground.drawn(ground.shapes.getFirst(), frame);

		assertThat(drawn.contains(frame.x(18.61), frame.y(46.32))).isTrue();
		assertThat(drawn.contains(frame.x(18.64), frame.y(46.32))).as("the clearing").isFalse();
		assertThat(drawn.getBounds2D().getMinX()).isCloseTo(frame.x(18.60), Offset.offset(.01));
	}
}
