package com.btl.portal.domain.photo;

import com.btl.portal.domain.photo.SmallPicture.Cut;
import com.btl.portal.domain.photo.SponsorLogoCut.Place;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A SPONSOR'S LOGO MADE FIT FOR THE BOX AND FOR THE STRIP ({@link SponsorLogoCut}).
 *
 * <p>Owner, PDL 19.12.2026: „portal sam pravi obe verzije (opseca prazan prostor i smanjuje za svako mesto)”. Each
 * case draws its own logo, with the mark AWAY FROM THE MIDDLE and of a size that is neither the picture's nor the
 * place's, so a cut that kept the rim, or one that cut a fixed share, or one that scaled to the wrong place, gives a
 * different number.
 */
class SponsorLogoCutTest {

	private static final int MARK = 0xFFFFC300;

	private static final int WHITE = 0xFFFFFFFF;

	private static final int RED = 0xFFC8102E;

	/** A picture of one colour (or of nothing) with a rectangle of the mark in it. */
	private static BufferedImage drawn(int width, int height, int ground, int left, int top, int markWidth,
			int markHeight) {
		BufferedImage picture = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);

		for (int down = 0; down < height; down++) {
			for (int across = 0; across < width; across++) {
				boolean inMark = across >= left && across < left + markWidth && down >= top && down < top + markHeight;

				picture.setRGB(across, down, inMark ? MARK : ground);
			}
		}

		return picture;
	}

	private static byte[] written(BufferedImage picture, String format) throws IOException {
		BufferedImage toWrite = picture;

		if ("jpeg".equals(format)) {
			toWrite = new BufferedImage(picture.getWidth(), picture.getHeight(), BufferedImage.TYPE_INT_RGB);
			toWrite.getGraphics().drawImage(picture, 0, 0, null);
		}

		ByteArrayOutputStream out = new ByteArrayOutputStream();

		ImageIO.write(toWrite, format, out);

		return out.toByteArray();
	}

	private static BufferedImage read(Cut cut) throws IOException {
		return ImageIO.read(new ByteArrayInputStream(cut.bytes()));
	}

	private static String size(BufferedImage picture) {
		return picture.getWidth() + "x" + picture.getHeight();
	}

	// THE RIM ------------------------------------------------------------------------------------------

	@Test
	void whatIsSeeThroughAroundTheMarkIsCutAwayAndNothingElse() throws IOException {
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(90, 40, 0, 13, 7, 31, 11), "png"), "image/png");

		for (Place place : Place.values()) {
			BufferedImage cut = read(cuts.get(place));

			assertThat(size(cut)).as(place.code()).isEqualTo("31x11");
			assertThat(cut.getRGB(0, 0)).as(place.code()).isEqualTo(MARK);
			assertThat(cut.getRGB(30, 10)).as(place.code()).isEqualTo(MARK);
			assertThat(cuts.get(place).mediaType()).isEqualTo("image/png");
		}
	}

	@Test
	void aBadgeOnAColouredPlateKeepsItsPlateAndIsOnlyMadeSmall() throws IOException {
		/* „Pločica i neprovidna pozadina ostaju kakve jesu; logo bez providnosti se samo smanjuje.” (PDL 19.12.2026)
		   The review's own picture: a red badge with white letters, a JPEG of 800 by 400. Cut by the colour of its
		   corners it came out 238 by 92, tight around the letters; whole, it is 328 by 164 (82 CSS pixels tall at a density of two) and 184 by 92. */
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(800, 400, RED, 150, 120, 500, 160), "jpeg"),
				"image/jpeg");

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("328x164");
		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("184x92");
	}

	@Test
	void aLightSloganOnAnOpaqueWhiteGroundIsKept() throws IOException {
		/* A PNG with nothing see-through: a dark mark and a slogan of #E8E8E8 on white. Whole, and the slogan is still
		   there where it was; cut by the colour of the corners, the slogan would be part of the rim. */
		BufferedImage picture = drawn(300, 120, WHITE, 20, 20, 100, 80);

		for (int down = 50; down < 70; down++) {
			for (int across = 150; across < 280; across++) {
				picture.setRGB(across, down, 0xFFE8E8E8);
			}
		}

		BufferedImage cut = read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.BOX));

		assertThat(size(cut)).isEqualTo("300x120");
		assertThat(cut.getRGB(200, 60)).isEqualTo(0xFFE8E8E8);
		assertThat(cut.getRGB(5, 5)).isEqualTo(WHITE);
	}

	@Test
	void aBadgeThatStandsOnNothingIsCutToItsPlateAndThePlateKeepsItsMargin() throws IOException {
		/* The same badge as a transparent PNG: the nothing around the plate goes, the red around the letters stays. */
		BufferedImage picture = drawn(800, 400, 0, 100, 50, 600, 300);

		for (int down = 50; down < 350; down++) {
			for (int across = 100; across < 700; across++) {
				boolean letters = across >= 250 && across < 550 && down >= 150 && down < 250;

				picture.setRGB(across, down, letters ? WHITE : RED);
			}
		}

		BufferedImage cut = read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.BOX));

		assertThat(size(cut)).isEqualTo("328x164");
		assertThat(cut.getRGB(3, 3)).as("the plate's margin").isEqualTo(RED);
	}

	@Test
	void aPictureWithNothingSeeThroughIsNotCut() throws IOException {
		BufferedImage picture = drawn(90, 40, WHITE, 40, 8, 32, 16);

		picture.setRGB(89, 39, 0xFF000000);

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("90x40");
	}

	@Test
	void aMarkThatReachesThreeCornersIsKeptToThem() throws IOException {
		/* A mark that reaches three corners, and nothing in the fourth: what can be seen reaches every edge. */
		BufferedImage picture = drawn(50, 30, MARK, 0, 0, 50, 30);

		for (int down = 20; down < 30; down++) {
			for (int across = 40; across < 50; across++) {
				picture.setRGB(across, down, 0);
			}
		}

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("50x30");
	}

	@Test
	void anOpaqueDarkGroundIsKeptWhateverItsColourIs() throws IOException {
		/* „Pločica i neprovidna pozadina ostaju kakve jesu” (PDL 19.12.2026). Black is not nothing: the rim is what
		   is see-through, and the cut reads the alpha and no colour. A cut that took black for nothing (the colour
		   channels all nought) or read a colour channel for the alpha would cut this to the mark, 32 by 16. */
		BufferedImage picture = drawn(90, 40, 0xFF000000, 40, 8, 32, 16);

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("90x40");
	}

	@Test
	void aGroundOfAlphaUnderTheFloorIsNothingAndOneAtTheFloorIsSeen() throws IOException {
		/* The floor is alpha 16 ({@code SponsorLogoCut.EMPTY_ALPHA}). Alpha 15 is nothing, so the rim goes and the mark
		   stands alone (32 by 16); alpha 16 is seen, so the picture is whole (90 by 40). Alpha 1 is the case a cut that
		   took only a pixel of nought for nothing would keep. */
		for (int faint : new int[] { 1, 8, 15 }) {
			BufferedImage picture = drawn(90, 40, (faint << 24) | 0xFFFFFF, 40, 8, 32, 16);

			assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
					.as("alpha " + faint).isEqualTo("32x16");
		}

		BufferedImage atTheFloor = drawn(90, 40, (16 << 24) | 0xFFFFFF, 40, 8, 32, 16);

		assertThat(size(read(SponsorLogoCut.of(written(atTheFloor, "png"), "image/png").get(Place.STRIP))))
				.as("alpha 16").isEqualTo("90x40");
	}

	@Test
	void aFaintPixelAloneOnNothingIsStillSeenAndHoldsTheCutOpenToIt() throws IOException {
		/* The ground is nothing and the one pixel in the corner is alpha 100: seen, so it is not rim. A threshold that
		 * counted anything short of opaque as nothing would cut it away and leave 32x16 (a mark with nothing beside it). */
		BufferedImage picture = drawn(90, 40, 0, 40, 8, 32, 16);

		picture.setRGB(0, 0, 0x64FFFFFF);

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("72x24");
	}

	@Test
	void aPictureIsHalvedOnlyWhileBothHalvesAreStillAtLeastTheSizeAsked() {
		/* 400 by 100 to 100 by 40: halved once to 200 by 50, and not again, because 25 is less than 40 though 100 is
		   not less than 100. Then drawn at the size asked. */
		BufferedImage made = SmallPicture.scaled(drawn(400, 100, WHITE, 0, 0, 0, 0), 100, 40);

		assertThat(size(made)).isEqualTo("100x40");
	}

	@Test
	void aPictureOfNothingButItsRimIsKeptWhole() throws IOException {
		assertThat(size(read(SponsorLogoCut.of(written(drawn(70, 20, 0, 0, 0, 0, 0), "png"), "image/png")
				.get(Place.BOX)))).isEqualTo("70x20");
	}

	@Test
	void nothingInsideTheMarkIsMadeSeeThroughOrRecoloured() throws IOException {
		/* A mark on nothing with a hole of nothing in it, and white beside the hole: the hole is part of the sign and
		   stays nothing, and the white stays white. */
		BufferedImage picture = drawn(60, 30, 0, 10, 5, 40, 20);

		for (int down = 12; down < 18; down++) {
			for (int across = 25; across < 35; across++) {
				picture.setRGB(across, down, across < 30 ? 0 : WHITE);
			}
		}

		BufferedImage cut = read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP));

		assertThat(size(cut)).isEqualTo("40x20");
		assertThat(cut.getRGB(16, 10) >>> 24).isZero();
		assertThat(cut.getRGB(22, 10)).isEqualTo(WHITE);
		assertThat(cut.getRGB(0, 0)).isEqualTo(MARK);
	}


	// THE MEASURE OF EACH PLACE ------------------------------------------------------------------------

	@Test
	void eachPlaceIsMadeSmallToItsOwnMeasureAndTheShapeIsKept() throws IOException {
		/* A mark of 1200 by 400, three to one, on a rim of nothing. The box is 164 tall, so 492 by 164; a tile is
		   236 by 92, and three to one fills its width first, so 236 by 79. */
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(1500, 700, 0, 211, 97, 1200, 400), "png"),
				"image/png");

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("492x164");
		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("236x79");
	}

	@Test
	void aTallMarkFillsTheHeightOfTheTile() throws IOException {
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(400, 500, 0, 30, 20, 200, 400), "png"), "image/png");

		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("46x92");
		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("82x164");
	}

	@Test
	void aMarkWiderThanTheWidestBoxIsHeldToTheBoxsWidth() throws IOException {
		/* Thirty to one: 164 tall would be 4920 wide, and the box is never wider than 1538 at a density of two. */
		BufferedImage cut = read(SponsorLogoCut.of(written(drawn(3000, 100, 0, 0, 0, 3000, 100), "png"), "image/png")
				.get(Place.BOX));

		assertThat(size(cut)).isEqualTo("1538x51");
	}

	@Test
	void aMarkSmallerThanThePlaceIsNotMadeLarger() throws IOException {
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(60, 40, 0, 5, 5, 50, 20), "png"), "image/png");

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("50x20");
		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("50x20");
	}

	@Test
	void theMeasuresAreTheOnesMeasuredInTheBrowser() {
		/* Home.css, measured in Chrome on 19.12.2026 (SponsorLogoCut.Place): a logo 82 tall (20.12.2026; it was 64, and 96 for a day) in a box at most 769
		   wide, and a tile of 120 by 48 (it had a border of one until 20.12.2026, and the cut was kept at 118 by 46); both at a density of two. */
		assertThat(Place.BOX.width() + "x" + Place.BOX.height()).isEqualTo("1538x164");
		assertThat(Place.STRIP.width() + "x" + Place.STRIP.height()).isEqualTo("236x92");
		assertThat(Place.BOX.code() + "," + Place.STRIP.code()).isEqualTo("box,strip");
	}

	// WHAT COMES OUT -----------------------------------------------------------------------------------

	@Test
	void aDrawingStaysPngEvenWhereNothingInItCanBeSeenThrough() throws IOException {
		Cut cut = SponsorLogoCut.of(written(drawn(60, 30, WHITE, 10, 5, 40, 20), "png"), "image/png").get(Place.BOX);

		assertThat(cut.mediaType()).isEqualTo("image/png");
		assertThat(read(cut).getColorModel().hasAlpha()).isTrue();
	}

	@Test
	void aPhotographSentAsJpegStaysJpeg() throws IOException {
		Cut cut = SponsorLogoCut.of(written(drawn(60, 30, WHITE, 10, 5, 40, 20), "jpeg"), "image/jpeg")
				.get(Place.BOX);

		assertThat(cut.mediaType()).isEqualTo("image/jpeg");
		assertThat(WhatAPictureIs.sniff(cut.bytes())).isEqualTo("image/jpeg");
	}

	@Test
	void aWebpIsCutAsADrawing() throws IOException {
		Cut cut = SponsorLogoCut.of(PicturesOfASize.webpUnderItsCeiling(), "image/webp").get(Place.STRIP);

		assertThat(cut.mediaType()).isEqualTo("image/png");
		assertThat(read(cut).getWidth()).isLessThanOrEqualTo(236);
		assertThat(read(cut).getHeight()).isLessThanOrEqualTo(92);
	}

	@Test
	void aJpegIsTurnedTheWayTheTelephoneSaysBeforeItIsCut() throws IOException {
		/* The drawing of 64 by 48, with the note that it is shown a quarter turned: as a browser shows it, it is 48
		   wide and 64 tall, which is what the box takes it as. A JPEG has no pixel that can be seen through, so nothing is cut away. */
		BufferedImage cut = read(SponsorLogoCut.of(PicturesThatCarryMetadata.aTelephoneJpeg(6), "image/jpeg")
				.get(Place.BOX));

		assertThat(size(cut)).isEqualTo("48x64");
	}

	@Test
	void aPictureLargerThanTheWorkingSizeIsReadCoarserAndStillCut() throws IOException {
		/* 2400 by 2000, more than four million pixels: read every second pixel, and the mark of 2000 by 1000 comes
		   out of it as one of 1000 by 500 before it is made small. */
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(2400, 2000, 0, 100, 300, 2000, 1000), "png"),
				"image/png");

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("328x164");
		assertThat(SmallPicture.whole(written(drawn(2400, 2000, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getWidth()).isEqualTo(1200);
		assertThat(SmallPicture.whole(written(drawn(2000, 2000, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getWidth()).as("exactly four million is read whole").isEqualTo(2000);
	}

	@Test
	void theWholeRefusesALongEdgeOnItsOwnAsTheSquareDoes() throws IOException {
		/* 8001 by 1 and 1 by 8001 are nowhere near the ceiling of pixels, so only the edge refuses them; 8000 by 1 and 1 by 8000 are taken. The decoder
		   does not lean on the door in front of it. */
		assertThatThrownBy(() -> SmallPicture.whole(written(drawn(8001, 1, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS)).isInstanceOf(IOException.class);
		assertThat(SmallPicture.whole(written(drawn(8000, 1, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getWidth()).isEqualTo(8000);
		assertThatThrownBy(() -> SmallPicture.whole(written(drawn(1, 8001, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS)).as("the height is asked as the width is").isInstanceOf(IOException.class);
		assertThat(SmallPicture.whole(written(drawn(1, 8000, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getHeight()).isEqualTo(8000);
	}

	@Test
	void whatTheCircleRefusesToReadThisRefusesToo() {
		/* The same ceilings as every picture the portal decodes, because it is the same decoder. */
		assertThatThrownBy(() -> SponsorLogoCut.of(PicturesOfASize.webpOverItsCeiling(), "image/webp"))
				.isInstanceOf(IOException.class);
		assertThatThrownBy(() -> SponsorLogoCut.of(PicturesOfASize.png(5_000, 5_001), "image/png"))
				.isInstanceOf(IOException.class);
	}
}
