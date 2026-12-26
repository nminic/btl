package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.Lettering.Anchor;
import com.btl.portal.domain.passport.Lettering.Lines;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.awt.Shape;
import java.awt.geom.Rectangle2D;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static com.btl.portal.domain.passport.Lettering.HEADING;
import static com.btl.portal.domain.passport.Lettering.PLAIN;
import static com.btl.portal.domain.passport.Lettering.VALUE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/**
 * THE LETTERS OF THE PASSPORT: which font draws what, and how a text is made to fit.
 */
class LetteringTest {

	/** The letters of the portal: ours, and those of the names of races and towns abroad. */
	private static final String OURS = "ČĆĐŠŽčćđšž ÄÖÜäöüß ÁÉÍÓÚáéíóú ÀÈÒàèò Ññ Çç Şşğı ŁłŻżĄąĘęŃńŚś ŐőŰű ĂăÂâÎîȘșȚț Øøå"
			+ " Ěěřůť ’–·…0123456789";

	/**
	 * ONE TEXT IS DRAWN IN ONE FONT, and each of the three is Barlow for our letters. A shape is compared and not a name:
	 * the same word in the other font is of another width.
	 */
	@ParameterizedTest
	@EnumSource(Lettering.class)
	void ourLettersAreAllKeptAndCyrillicGoesToTheFontThatHasIt(Lettering letters) {
		assertThat(Lettering.printable(OURS)).isEqualTo(OURS);
		assertThat(Lettering.printable("Београдски маратон")).isEqualTo("Београдски маратон");

		/* One Cyrillic letter takes the whole text to the other font, so the letters before it are of that font too. */
		double inBarlow = letters.width("Beograd", 100, 0);
		double inTheOther = letters.width("BeogradБ", 100, 0) - letters.width("Б", 100, 0);

		assertThat(inTheOther).as("the other font is the wider one").isGreaterThan(inBarlow * 1.1);
	}

	/** Every country the portal has can stand at the head of a stamp, in capitals, without losing a letter. */
	@Test
	void theNameOfEveryCountryIsKeptWhole() throws IOException {
		JsonNode countries = new ObjectMapper()
				.readTree(Files.readString(Path.of("../frontend/src/data/countries.json")));
		int[] seen = {0};

		countries.forEach(group -> group.forEach(one -> {
			String name = one.path("name").asString().toUpperCase(java.util.Locale.ROOT);
			seen[0]++;
			assertThat(Lettering.printable(name)).isEqualTo(name);
		}));

		assertThat(seen[0]).isGreaterThan(200);
	}

	/** ḥ is in no font of the portal: 139 towns of the codebook have such a letter. */
	@Test
	void aLetterNoFontHasLosesItsMarkAndNotItself() {
		assertThat(Lettering.printable("Al Ḥasakah")).isEqualTo("Al Hasakah");
	}

	@Test
	void whatIsNoLetterIsNotDrawn() {
		assertThat(Lettering.printable("Ana 🏃 Anić\u0007")).isEqualTo("Ana Anić");
		assertThat(Lettering.printable("\u202E")).isEmpty();
	}

	/** The three weights are three fonts, or the letters of a stamp would all be of one. */
	@Test
	void theThreeAreThreeFonts() {
		assertThat(List.of(HEADING.width("Maraton", 100, 0), VALUE.width("Maraton", 100, 0),
				PLAIN.width("Maraton", 100, 0))).doesNotHaveDuplicates();
	}

	/** The licence of a font goes where the font goes. */
	@Test
	void theLicenceStandsBesideTheFonts() throws IOException {
		try (InputStream licence = getClass().getResourceAsStream("/fonts/Barlow-LICENSE.txt")) {
			assertThat(new String(licence.readAllBytes(), StandardCharsets.UTF_8)).contains("SIL OPEN FONT LICENSE");
		}
	}

	@Test
	void aWidthGrowsWithTheSizeAndTheSpacing() {
		assertThat(PLAIN.width("Valencia", 50, 0)).isCloseTo(PLAIN.width("Valencia", 100, 0) / 2, within(0.001));
		assertThat(PLAIN.width("Valencia", 50, 3)).isCloseTo(PLAIN.width("Valencia", 50, 0) + 24, within(0.001));
	}

	@Test
	void aTextTakesTheLargestSizeItFitsAt() {
		double wide = PLAIN.width("Valencia", 40, 1);

		assertThat(PLAIN.fit("Valencia", 60, 20, wide + 0.01, 1)).isEqualTo(40);
		assertThat(PLAIN.fit("Valencia", 35, 20, wide, 1)).as("no larger than it may be").isEqualTo(35);
		assertThat(PLAIN.fit("Valencia", 60, 45, wide, 1)).as("no smaller either").isEqualTo(45);
	}

	@Test
	void whatIsCutIsTheLongestBeginningThatFits() {
		String text = "Međunarodna ulična trka";
		double wide = PLAIN.width("Međunarodna…", 30, 0);

		assertThat(PLAIN.cut(text, 30, wide + 0.01, 0)).as("and no space before the ellipsis").isEqualTo("Međunarodna…");
		assertThat(PLAIN.cut(text, 30, 1000, 0)).isEqualTo(text);
		assertThat(PLAIN.cut(text, 30, 1, 0)).as("never less than the ellipsis").isEqualTo("…");
		assertThat(PLAIN.cut(text, 30, wide - 5, 0)).isEqualTo("Međunarodn…");
	}

	@Test
	void theLettersStandWhereTheyAreAnchored() {
		double wide = HEADING.width("MIN", 60, 4);

		assertThat(HEADING.drawn("MIN", 60, 4, 200, 90, Anchor.START).getBounds2D().getMinX()).isBetween(200.0, 206.0);
		assertThat(HEADING.drawn("MIN", 60, 4, 200, 90, Anchor.END).getBounds2D().getMinX())
				.isBetween(200 - wide, 206 - wide);
		assertThat(HEADING.drawn("MIN", 60, 4, 200, 90, Anchor.MIDDLE).getBounds2D().getMinX())
				.isBetween(200 - wide / 2, 206 - wide / 2);
		assertThat(HEADING.drawn("MIN", 60, 4, 200, 90, Anchor.START).getBounds2D().getMaxY()).isCloseTo(90, within(1.0));
		assertThat(HEADING.drawn("MIN", 60, 4, 0, 0, Anchor.START).getBounds2D().getWidth())
				.as("the spacing is between the letters")
				.isCloseTo(HEADING.drawn("MIN", 60, 0, 0, 0, Anchor.START).getBounds2D().getWidth() + 8, within(0.1));
		assertThat(HEADING.drawn("", 60, 0, 0, 0, Anchor.START).getBounds2D().isEmpty()).isTrue();
	}

	@Test
	void theLettersOnACircleStandOnItTheirMiddleAtTheTop() {
		Rectangle2D along = HEADING.drawnAlongACircle("OHHO", 40, 2, 100).getBounds2D();

		assertThat(along.getCenterX()).isCloseTo(0, within(1.5));
		assertThat(along.getMinY()).as("as high as the letters are").isBetween(-131.0, -127.0);
		assertThat(along.getMaxY()).as("and down with the circle at the sides").isBetween(-99.0, -60.0);
	}

	@Test
	void aNameThatFitsStaysOnOneLine() {
		Lines lines = PLAIN.wrapped("Larnaka marathon", 34, 28, 400, 400);

		assertThat(lines.texts()).containsExactly("Larnaka marathon");
		assertThat(lines.size()).isEqualTo(34);
		assertThat(lines.cut()).isFalse();
	}

	/** A fifth off the size is the price of one line, and no more: past it the name is broken. */
	@Test
	void aNameIsBrokenWhereTwoLinesKeepItLarger() {
		String race = "Larnaka marathon";
		double whole = PLAIN.width(race, 40, 0);

		assertThat(PLAIN.wrapped(race, 40, 20, whole * 0.81, whole * 0.81).texts()).containsExactly(race);
		assertThat(PLAIN.wrapped(race, 40, 20, whole * 0.75, whole * 0.75).texts())
				.containsExactly("Larnaka", "marathon");
	}

	/** Of the breaks that keep one size, the one whose longer line is shorter. */
	@Test
	void theBreakIsTheEvenOne() {
		assertThat(PLAIN.wrapped("Mala Sveta gora trka", 34, 28, PLAIN.width("Mala Sveta gora", 34, 0) + 1,
				PLAIN.width("Mala Sveta gora", 34, 0) + 1).texts()).containsExactly("Mala Sveta", "gora trka");
	}

	@Test
	void aWordThatCannotBeBrokenStaysWholeWhereItFitsAndIsCutWhereItDoesNot() {
		double wide = PLAIN.width("Weihnachtsmarathon", 28, 0);

		assertThat(PLAIN.wrapped("Weihnachtsmarathon", 40, 28, wide + 0.5, wide + 0.5))
				.isEqualTo(new Lines(List.of("Weihnachtsmarathon"), 28));
		assertThat(PLAIN.wrapped("Weihnachtsmarathon", 40, 28, wide - 40, wide - 40).cut()).isTrue();
	}

	/** Two lines are no better than one where the longer word of them is what does not fit: one line stays. */
	@Test
	void twoLinesThatAreNoLargerAreNotTaken() {
		String race = "I Weihnachtsmarathon";
		double wide = PLAIN.width(race, 28, 0) + 0.5;
		Lines lines = PLAIN.wrapped(race, 40, 28, wide, wide * 0.7);

		assertThat(lines).isEqualTo(new Lines(List.of(race), 28));
	}

	@Test
	void whatFitsOnNeitherLineIsCutOnTheOneItRunsOver() {
		Lines lines = PLAIN.wrapped("Kratko Weihnachtsmarathonweihnachtsmarathon", 40, 28, 200, 200);

		assertThat(lines.size()).isEqualTo(28);
		assertThat(lines.texts().getFirst()).isEqualTo("Kratko");
		assertThat(lines.texts().getLast()).startsWith("Weihnachts").endsWith("…");
		assertThat(PLAIN.widest(lines)).isLessThanOrEqualTo(200);
	}

	@Test
	void wordsFillAsFewLinesAsHoldThemAndAHyphenTakesNoSpace() {
		assertThat(PLAIN.filled(List.of("Marathon", "des", "Alpes-", "Maritimes"), 28,
				PLAIN.width("Marathon des", 28, 0) + 1)).containsExactly("Marathon des", "Alpes-", "Maritimes");
		assertThat(PLAIN.filled(List.of("Alpes-", "Maritimes"), 28, 1000)).containsExactly("Alpes-Maritimes");
	}

	private static boolean same(Shape one, Shape other) {
		return one.getBounds2D().equals(other.getBounds2D());
	}

	/** One text drawn twice is one shape: nothing in a font is changed by drawing with it. */
	@Test
	void drawingLeavesTheFontAsItWas() {
		Shape before = HEADING.drawn("POLJSKA", 40, 3, 0, 0, Anchor.MIDDLE);
		HEADING.drawnAlongACircle("POLJSKA", 40, 9, 80);

		assertThat(same(before, HEADING.drawn("POLJSKA", 40, 3, 0, 0, Anchor.MIDDLE))).isTrue();
	}
}
