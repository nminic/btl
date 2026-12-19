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
	void aRimOfTheOneColourOfAllFourCornersIsCutAway() throws IOException {
		/* And a patch of nothing in that rim, away from the corners, is rim too. */
		BufferedImage picture = drawn(90, 40, WHITE, 60, 3, 17, 29);

		for (int across = 5; across < 15; across++) {
			picture.setRGB(across, 20, 0);
		}

		BufferedImage cut = read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP));

		assertThat(size(cut)).isEqualTo("17x29");
	}

	@Test
	void aRimWithTheNoiseAJpegLeavesIsStillOneColour() throws IOException {
		/* Saved as JPEG, the white around the mark is no longer exactly white. Cut to within the block of the
		   mark, where the JPEG bleeds it, and nowhere near the 90 by 40 it came in. */
		BufferedImage cut = read(SponsorLogoCut.of(written(drawn(90, 40, WHITE, 40, 8, 32, 16), "jpeg"), "image/jpeg")
				.get(Place.STRIP));

		assertThat(cut.getWidth()).isBetween(32, 48);
		assertThat(cut.getHeight()).isBetween(16, 32);
	}

	@Test
	void aPictureWhoseCornersDisagreeHasNoRimAndIsNotCut() throws IOException {
		BufferedImage picture = drawn(90, 40, WHITE, 40, 8, 32, 16);

		picture.setRGB(89, 39, 0xFF000000);

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("90x40");
	}

	@Test
	void onlyOneCornerSeeThroughIsEnoughToNameTheRim() throws IOException {
		/* A mark that reaches three corners, and nothing in the fourth: the rim is what is see-through. */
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
	void cornersThatAreHalfSeeThroughNameNoRim() throws IOException {
		/* Neither nothing (alpha 100 is seen) nor a colour that is fully there: no rim is named and nothing is cut.
		   One corner half there and three white, so each side of „both are fully there" is asked. */
		BufferedImage picture = drawn(90, 40, WHITE, 40, 8, 32, 16);

		picture.setRGB(0, 0, 0x64FFFFFF);

		assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
				.isEqualTo("90x40");
	}

	@Test
	void eachOfTheThreeColoursOnItsOwnTellsTwoCornersApart() throws IOException {
		/* The fourth corner differs from white in one colour only, by 25: one more than the noise allowed. */
		for (int corner : new int[] {0xFFE6FFFF, 0xFFFFE6FF, 0xFFFFFFE6}) {
			BufferedImage picture = drawn(90, 40, WHITE, 40, 8, 32, 16);

			picture.setRGB(89, 39, corner);

			assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
					.as(Integer.toHexString(corner)).isEqualTo("90x40");

			picture.setRGB(89, 39, corner | 0x010101);

			assertThat(size(read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP))))
					.as("24 apart is the same colour: " + Integer.toHexString(corner | 0x010101)).isEqualTo("32x16");
		}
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
		/* A mark with a hole of the rim's own colour in it: the hole is part of the sign, and stays. */
		BufferedImage picture = drawn(60, 30, WHITE, 10, 5, 40, 20);

		for (int down = 12; down < 18; down++) {
			for (int across = 25; across < 35; across++) {
				picture.setRGB(across, down, WHITE);
			}
		}

		BufferedImage cut = read(SponsorLogoCut.of(written(picture, "png"), "image/png").get(Place.STRIP));

		assertThat(size(cut)).isEqualTo("40x20");
		assertThat(cut.getRGB(20, 10)).isEqualTo(WHITE);
		assertThat(cut.getRGB(0, 0)).isEqualTo(MARK);
	}

	// THE MEASURE OF EACH PLACE ------------------------------------------------------------------------

	@Test
	void eachPlaceIsMadeSmallToItsOwnMeasureAndTheShapeIsKept() throws IOException {
		/* A mark of 1200 by 400, three to one, on a rim of nothing. The box is 128 tall, so 384 by 128; a tile is
		   236 by 92, and three to one fills its width first, so 236 by 79. */
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(1500, 700, 0, 211, 97, 1200, 400), "png"),
				"image/png");

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("384x128");
		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("236x79");
	}

	@Test
	void aTallMarkFillsTheHeightOfTheTile() throws IOException {
		Map<Place, Cut> cuts = SponsorLogoCut.of(written(drawn(400, 500, 0, 30, 20, 200, 400), "png"), "image/png");

		assertThat(size(read(cuts.get(Place.STRIP)))).isEqualTo("46x92");
		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("64x128");
	}

	@Test
	void aMarkWiderThanTheWidestBoxIsHeldToTheBoxsWidth() throws IOException {
		/* Thirty to one: 128 tall would be 3840 wide, and the box is never wider than 1538 at a density of two. */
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
		/* Home.css, measured in Chrome on 19.12.2026 (SponsorLogoCut.Place): a logo 64 tall in a box at most 769
		   wide, and a tile of 118 by 46 inside its border; both at a density of two. */
		assertThat(Place.BOX.width() + "x" + Place.BOX.height()).isEqualTo("1538x128");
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
		   wide and 64 tall, which is what the box takes it as. Its corners disagree, so nothing is cut away. */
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

		assertThat(size(read(cuts.get(Place.BOX)))).isEqualTo("256x128");
		assertThat(SmallPicture.whole(written(drawn(2400, 2000, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getWidth()).isEqualTo(1200);
		assertThat(SmallPicture.whole(written(drawn(2000, 2000, 0, 0, 0, 1, 1), "png"), "image/png",
				SponsorLogoCut.WORKING_PIXELS).getWidth()).as("exactly four million is read whole").isEqualTo(2000);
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
