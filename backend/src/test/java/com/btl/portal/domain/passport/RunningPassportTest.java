package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Member;
import com.btl.portal.domain.passport.PassportPage.Row;
import com.btl.portal.domain.passport.RunningPassport.Written;
import com.btl.portal.domain.passport.WhichRacesAreStamped.Run;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.NotFoundException;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.Image;
import java.awt.Rectangle;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.btl.portal.domain.passport.Lettering.HEADING;
import static com.btl.portal.domain.passport.Lettering.PLAIN;
import static com.btl.portal.domain.passport.Lettering.VALUE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE PASSPORT AS IT IS DRAWN, MEASURED ON THE PIXELS OF THE FINISHED JPEG.
 *
 * <p>What is measured is what a decision names or a reader would see broken: the two measures, the code that a
 * telephone has to read, the picture or the initials, the outline of the country he lives in, the ink of the longest
 * race, and that nothing written, however long, leaves its column.
 */
class RunningPassportTest {

	private static final String PORTAL = "https://balkanskatrkackaliga.net";

	private static final Color RED = new Color(0xd0, 0x20, 0x20);

	private static final Member NIKOLA = new Member("000001", "Nikola", "Minić", "M 40-54", "HTEC", "RS", null);

	private static final Member ENDLESS = new Member("999999", "Wwwwwwwwwwwwwwwwwwwwwwwwww", "Mmmmmmmm-Wwwwwwwwwwwwwwwww",
			"M 40-54", "W".repeat(20) + " " + "M".repeat(60), "RS", null);

	private static List<Run> runs(int countries, String longest) {
		List<String> codes = List.of("PL", "ES", "SK", "GR", "CY", "IT", "BG", "AT", "US", "RS", "BA");
		List<Run> runs = new ArrayList<>();

		for (int at = 0; at < countries; at++) {
			runs.add(new Run(codes.get(at), "Država " + codes.get(at), "Grad", "Grad", "Trka " + at,
					LocalDate.of(2026, 1, 1 + at), at == 0 ? longest : "short", BigDecimal.valueOf(100 - at)));
		}

		return runs;
	}

	private static PassportPage page(Member member, Format format, WhatAPassportSays says) {
		return PassportPage.of(member, runs(9, "ultra"), says, format, PORTAL);
	}

	private static BufferedImage drawn(PassportPage page, BufferedImage portrait) throws IOException {
		return ImageIO.read(new ByteArrayInputStream(RunningPassport.jpeg(page, portrait)));
	}

	private static BufferedImage portrait(Format format, Color colour) {
		int side = RunningPassport.portraitSide(format);
		BufferedImage square = new BufferedImage(side, side, BufferedImage.TYPE_INT_ARGB_PRE);
		Graphics2D pen = square.createGraphics();
		pen.setColor(colour);
		pen.fillRect(0, 0, side, side);
		pen.dispose();
		return square;
	}

	private static int apart(int one, int other) {
		Color first = new Color(one);
		Color second = new Color(other);

		return Math.abs(first.getRed() - second.getRed()) + Math.abs(first.getGreen() - second.getGreen())
				+ Math.abs(first.getBlue() - second.getBlue());
	}

	/** How many points of a piece of the page are not as they are on another, by more than a second JPEG moves them. */
	private static long different(BufferedImage one, BufferedImage other, Rectangle in) {
		long different = 0;

		for (int y = in.y; y < in.y + in.height; y++) {
			for (int x = in.x; x < in.x + in.width; x++) {
				different += apart(one.getRGB(x, y), other.getRGB(x, y)) > 90 ? 1 : 0;
			}
		}

		return different;
	}

	@ParameterizedTest
	@CsvSource({"FEED, 1350", "STORY, 1920"})
	void aPassportIsAJpegOfOneOfTwoMeasuresAndTheSameEachTime(Format format, int height) throws IOException {
		byte[] jpeg = RunningPassport.jpeg(page(NIKOLA, format, WhatAPassportSays.SERBIAN), null);
		BufferedImage picture = ImageIO.read(new ByteArrayInputStream(jpeg));

		assertThat(picture.getWidth()).isEqualTo(1080);
		assertThat(picture.getHeight()).isEqualTo(height);
		assertThat(jpeg[0] & 0xFF).isEqualTo(0xFF);
		assertThat(jpeg[1] & 0xFF).isEqualTo(0xD8);
		assertThat(RunningPassport.jpeg(page(NIKOLA, format, WhatAPassportSays.SERBIAN), null)).isEqualTo(jpeg);
	}

	/**
	 * THE CODE OPENS HIS PROFILE, read off the JPEG itself, whole and as small as a feed shows it. The member is not
	 * the only one whose passport is read, or a code that always carried the first number would do.
	 */
	@ParameterizedTest
	@CsvSource({"FEED, SERBIAN, 000001", "FEED, ENGLISH, 000001", "STORY, SERBIAN, 000001", "STORY, ENGLISH, 000001",
			"FEED, SERBIAN, 987654", "STORY, SERBIAN, 987654"})
	void theCodeIsReadOffThePictureWholeAndFourHundredPixelsWide(Format format, WhatAPassportSays says, String number)
			throws IOException {
		BufferedImage picture = drawn(page(new Member(number, "Ana", "Anić", "Ž 40-54", null, "RS", null), format, says),
				null);
		String address = PORTAL + "/" + says.code() + "/takmicar/" + number;

		assertThat(read(picture, 1080)).isEqualTo(address);
		assertThat(read(picture, 720)).isEqualTo(address);
		assertThat(read(picture, 400)).isEqualTo(address);
	}

	private static String read(BufferedImage picture, int wide) {
		int high = picture.getHeight() * wide / picture.getWidth();
		BufferedImage small = new BufferedImage(wide, high, BufferedImage.TYPE_INT_RGB);
		small.getGraphics().drawImage(picture.getScaledInstance(wide, high, Image.SCALE_AREA_AVERAGING), 0, 0, null);
		BinaryBitmap seen = new BinaryBitmap(new HybridBinarizer(
				new RGBLuminanceSource(wide, high, small.getRGB(0, 0, wide, high, null, 0, wide))));

		try {
			return new QRCodeReader().decode(seen, Map.of(DecodeHintType.TRY_HARDER, true)).getText();
		} catch (NotFoundException | com.google.zxing.FormatException | com.google.zxing.ChecksumException notRead) {
			return "not read at " + wide + ": " + notRead;
		}
	}

	/** An address that no code holds is refused and not drawn as nothing. */
	@Test
	void anAddressNoCodeHoldsIsRefused() {
		assertThatThrownBy(() -> RunningPassport.encoded("x".repeat(5000))).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void aPortalBuiltWithoutAPictureSaysSo() {
		assertThatThrownBy(() -> RunningPassport.resource("/passport/none.jpg"))
				.isInstanceOf(IllegalArgumentException.class);
	}

	/** Where the picture is: its middle is of its colour, and without one the initials are written there. */
	@ParameterizedTest
	@CsvSource({"FEED, 229, 927", "STORY, 261, 533"})
	void hisPictureIsInTheFrameAndWithoutOneHisInitialsAre(Format format, int x, int y) throws IOException {
		PassportPage page = page(NIKOLA, format, WhatAPassportSays.SERBIAN);
		BufferedImage with = drawn(page, portrait(format, RED));
		BufferedImage without = drawn(page, null);
		int half = RunningPassport.portraitSide(format) / 2 - 12;

		for (int[] corner : new int[][] {{0, 0}, {half, -half}, {-half, half}, {half, half}}) {
			assertThat(apart(with.getRGB(x + corner[0], y + corner[1]), RED.getRGB())).isLessThan(60);
		}

		assertThat(dark(without, new Rectangle(x - 90, y - 60, 180, 120))).as("the initials").isGreaterThan(3000);
		assertThat(dark(with, new Rectangle(x - 90, y - 60, 180, 120))).isZero();
	}

	private static long dark(BufferedImage picture, Rectangle in) {
		long dark = 0;

		for (int y = in.y; y < in.y + in.height; y++) {
			for (int x = in.x; x < in.x + in.width; x++) {
				dark += apart(picture.getRGB(x, y), 0x0b2450) < 60 ? 1 : 0;
			}
		}

		return dark;
	}

	/**
	 * THE OUTLINE OF THE COUNTRY HE LIVES IN stands behind his data, pale; without one the page is as it is with no
	 * country, and two countries are two outlines.
	 */
	@Test
	void theCountryHeLivesInStandsBehindHisData() throws IOException {
		Map<String, BufferedImage> of = new java.util.HashMap<>();

		for (String code : new String[] {"RS", "ME", "UA", null}) {
			of.put(String.valueOf(code), drawn(page(new Member("000001", "A", "B", null, null, code, null), Format.FEED,
					WhatAPassportSays.SERBIAN), null));
		}

		assertThat(moved(of.get("RS"), of.get("null"))).isGreaterThan(5000);
		assertThat(moved(of.get("RS"), of.get("ME"))).isGreaterThan(5000);
		assertThat(moved(of.get("UA"), of.get("null"))).as("a country with no outline").isZero();
	}

	/** Points of the column of his data that are lighter or darker, however little. */
	private static long moved(BufferedImage one, BufferedImage other) {
		long moved = 0;

		for (int y = 762; y < 1092; y++) {
			for (int x = 418; x < 706; x++) {
				moved += apart(one.getRGB(x, y), other.getRGB(x, y)) > 8 ? 1 : 0;
			}
		}

		return moved;
	}

	/** The ink of the prominent stamp is of the kind of the longest race, and the ink of the others of their own. */
	@ParameterizedTest
	@CsvSource({"ultra", "marathon", "unscored"})
	void theProminentStampIsInTheInkOfTheLongestRace(String kind) throws IOException {
		BufferedImage picture = drawn(PassportPage.of(NIKOLA, runs(9, kind), WhatAPassportSays.SERBIAN, Format.FEED,
				PORTAL), null);

		assertThat(ink(picture, new Rectangle(75, 100, 60, 30), StampComposer.INKS.get(kind)))
				.as("points of the solid band").isGreaterThan(900);
	}

	/** Its heading is what is left of the paper in the band, and every stamp has a frame. */
	@Test
	void theHeadingOfTheProminentStampIsPaperAndItsFrameIsInk() throws IOException {
		BufferedImage picture = drawn(page(NIKOLA, Format.FEED, WhatAPassportSays.SERBIAN), null);
		Color red = StampComposer.INKS.get("ultra");
		long paper = 0;

		for (int y = 110; y < 150; y++) {
			for (int x = 200; x < 340; x++) {
				paper += new Color(picture.getRGB(x, y)).getGreen() > 180 ? 1 : 0;
			}
		}

		assertThat(paper).as("points of the letters").isGreaterThan(900);
		assertThat(ink(picture, new Rectangle(200, 110, 140, 40), red)).as("points of the band").isGreaterThan(1500);
		/* The left side of the frame, which leans three degrees, below the band and above the stamp under it. */
		assertThat(ink(picture, new Rectangle(50, 185, 20, 60), red)).as("points of the frame").isGreaterThan(120);
		/* And it leans: its right side stands higher than its left by a twentieth of what is between them. */
		assertThat(ink(picture, new Rectangle(440, 92, 30, 10), red)).as("the band at its right").isGreaterThan(150);
		assertThat(ink(picture, new Rectangle(60, 92, 30, 10), red)).as("above the band at its left").isZero();
		assertThat(ink(picture, new Rectangle(60, 156, 30, 10), red)).as("the band at its left").isGreaterThan(150);
		assertThat(ink(picture, new Rectangle(440, 156, 30, 10), red)).as("below the band at its right").isLessThan(20);
	}

	private static long ink(BufferedImage picture, Rectangle in, Color ink) {
		long inked = 0;

		for (int y = in.y; y < in.y + in.height; y++) {
			for (int x = in.x; x < in.x + in.width; x++) {
				inked += apart(picture.getRGB(x, y), ink.getRGB()) < 90 ? 1 : 0;
			}
		}

		return inked;
	}

	/**
	 * NOTHING LEAVES ITS COLUMN, with names, a team, races and an address no member has: between the picture and the
	 * data, between the data and the code, and outside the margins the page is as it is without a word on it.
	 */
	@ParameterizedTest
	@EnumSource(Format.class)
	void whateverIsWrittenStaysInItsColumn(Format format) throws IOException {
		List<Run> runs = runs(11, "ultra").stream().map(run -> new Run(run.countryCode(), "W".repeat(40), run.town(),
				run.townShown(), "W".repeat(70) + run.race(), run.day(), run.kind(),
				run.kilometres().multiply(BigDecimal.valueOf(1_234_567.5)))).toList();
		BufferedImage full = drawn(PassportPage.of(ENDLESS, runs, WhatAPassportSays.SERBIAN, format,
				"https://jedna-veoma-dugacka-adresa.balkanskatrkackaliga.net"), portrait(format, RED));
		BufferedImage ground = RunningPassport.resource("/passport/ground-" + format.name().toLowerCase() + ".jpg");
		boolean feed = format == Format.FEED;
		int data = feed ? 762 : 392;
		int left = feed ? 64 : 120;
		int right = feed ? 1016 : 960;
		int picture = RunningPassport.portraitSide(format) + 14;
		int code = feed ? 287 : 246;

		assertThat(different(full, ground, new Rectangle(0, 0, 1080, 44))).as("over the first line").isZero();
		assertThat(different(full, ground, new Rectangle(0, 0, 40, full.getHeight()))).as("the left edge").isZero();
		assertThat(different(full, ground, new Rectangle(1042, 0, 38, full.getHeight()))).as("the right edge").isZero();
		assertThat(different(full, ground, new Rectangle(left + picture + 2, data, 19, picture)))
				.as("between the picture and the data").isZero();
		assertThat(different(full, ground, new Rectangle(right - code - 20, data, 18, picture - 60)))
				.as("between the data and the code").isZero();
		assertThat(different(full, ground, new Rectangle(left, data + picture + 12, right - left, feed ? 16 : 38)))
				.as("between the data and the bar").isZero();
	}

	@Test
	void aNameIsAsLargeAsItFitsAndNoNameAnybodyHasIsCut() {
		assertThat(RunningPassport.name(List.of("Ana", "Ilić"), 287, 260))
				.isEqualTo(new Lettering.Lines(List.of("Ana", "Ilić"), 104));

		/* Small for want of height, which no break mends. */
		assertThat(RunningPassport.name(List.of("Ana", "Ilić"), 287, 80))
				.isEqualTo(new Lettering.Lines(List.of("Ana", "Ilić"), 44));

		Lettering.Lines hyphened = RunningPassport.name(List.of("Konstantinela", "Hadžistojanović-Petrovska"), 287, 175);
		assertThat(hyphened.texts()).containsExactly("Konstantinela", "Hadžistojanović-", "Petrovska");
		assertThat(HEADING.widest(hyphened)).isLessThanOrEqualTo(287);

		/* One word that fits on no line even at 32 pixels is halved, the first half ending after a vowel. */
		assertThat(RunningPassport.name(List.of("Ana", "Papadimitrakopoulosanović"), 287, 175).texts())
				.containsExactly("Ana", "Papadimitrako-", "poulosanović");
		/* With no vowel to end after it is halved all the same, near its end. */
		List<String> halves = RunningPassport.name(List.of("A", "Mmmmmmmmmmmmmmmmm"), 287, 175).texts();
		assertThat(String.join("", halves).replace("-", "")).isEqualTo("AMmmmmmmmmmmmmmmmm");
		assertThat(halves).hasSizeGreaterThan(2);

		/* And what fits in no number of lines stays in its column. */
		Lettering.Lines endless = RunningPassport.name(List.of("W".repeat(90), "Mmmmm"), 287, 175);
		assertThat(endless.texts()).hasSize(2);
		assertThat(endless.texts().getFirst()).endsWith("…");
		assertThat(HEADING.widest(endless)).isLessThanOrEqualTo(287);
	}

	/** A letter that hangs below the line takes room from the name: it may not touch the line under it. */
	@Test
	void aLetterThatHangsBelowTakesRoom() {
		assertThat(RunningPassport.name(List.of("Ana", "Agy"), 287, 150).size())
				.isLessThan(RunningPassport.name(List.of("Ana", "Ali"), 287, 150).size());
	}

	@Test
	void aTeamGoesToASecondLineAndIsCutOnlyWhenItFitsOnNeither() {
		double beside = 287 - PLAIN.width("Tim", 29, 0) - 16;

		assertThat(RunningPassport.written(new Row("Tim", "HTEC"), 287))
				.isEqualTo(new Written(new Lettering.Lines(List.of("HTEC"), 38)));
		assertThat(RunningPassport.written(new Row("Tim", "Homoljski Maratonci"), 287).value().texts()).hasSize(1);

		Written two = RunningPassport.written(new Row("Tim", "Trkački klub Homoljski Maratonci"), 287);
		assertThat(String.join(" ", two.value().texts())).isEqualTo("Trkački klub Homoljski Maratonci");
		assertThat(two.value().size()).isGreaterThan(28);
		assertThat(two.high(45)).isEqualTo(77);
		assertThat(VALUE.width(two.value().texts().getFirst(), two.value().size(), 0)).isLessThanOrEqualTo(beside);
		assertThat(VALUE.width(two.value().texts().getLast(), two.value().size(), 0)).isLessThanOrEqualTo(287);

		/* Of the breaks, the one that keeps the letters largest and not the last that fits. */
		assertThat(RunningPassport.written(new Row("Tim", "Homoljski Maratonci Brzi Vuk"), 287).value())
				.isEqualTo(new Lettering.Lines(List.of("Homoljski", "Maratonci Brzi Vuk"), 34));

		Written cut = RunningPassport.written(
				new Row("Tim", "Udruženje ljubitelja planinskog trčanja Homoljskih planina i okoline"), 287);
		assertThat(cut.value().texts()).hasSize(2);
		assertThat(cut.value().texts().getFirst()).isEqualTo("Udruženje ljubitelja");
		assertThat(cut.value().texts().getLast()).startsWith("planinskog").endsWith("…");

		Written oneWord = RunningPassport.written(new Row("Tim", "W".repeat(30)), 287);
		assertThat(oneWord.value().texts()).hasSize(1);
		assertThat(oneWord.value().texts().getFirst()).endsWith("…");
		assertThat(oneWord.value().size()).isEqualTo(28);
		assertThat(VALUE.widest(oneWord.value())).isLessThanOrEqualTo(beside);
	}
}
