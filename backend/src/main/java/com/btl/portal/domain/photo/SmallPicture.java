package com.btl.portal.domain.photo;

import com.twelvemonkeys.imageio.plugins.webp.WebPImageReaderSpi;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Arrays;

/**
 * THE PICTURE A CIRCLE DRAWS, CUT AND MADE SMALL ON THE SERVER.
 *
 * <p>PDL, 23.10.2026, the owner choosing between offered outcomes, with my recommendation:
 * „Server pravi i šalje umanjenu, već isečenu sliku za kružiće (Top 10 i svuda gde se slika
 * prikazuje mala); original ostaje za profil." Until then every circle on the portal asked for
 * the whole original and the browser cut it with {@code object-position} and {@code scale}
 * ({@code frontend/src/components/crop.ts}, {@code fittedTo}), so a circle of 64 pixels cost a
 * download of the whole photograph: 624 KB measured for one.
 *
 * <p><b>The crop means here exactly what it means in the browser, and that is the whole of
 * what this class must get right.</b> ADL A17 and V21: three fractions, the third the
 * diameter as a share of the picture's SHORTER edge, and {@code x} and {@code y} where that
 * square sits along whatever room is left over in each direction. {@code frameOf} in
 * {@code crop.ts} spells the same arithmetic for the moderator's view; {@link #squareOf} is
 * its twin, in pixels instead of percentages.
 *
 * <p><b>And it is measured on the picture AS A BROWSER SHOWS IT, which is not always the
 * picture as it is stored.</b> A telephone writes a photograph in the orientation its sensor
 * had and adds an EXIF note saying how to turn it, and every browser turns it
 * ({@code image-orientation: from-image} is the default). The member chose his circle over
 * the turned picture, so a cut taken over the stored one would land on the wrong part of it.
 * {@link #orientationOf} reads that note and {@link #upright} applies it. Read for JPEG only,
 * which is where telephones write it; a PNG or WebP carrying the same note is drawn as
 * stored, and that is a boundary written down rather than a turn guessed at.
 *
 * <p><b>The size is {@value #SIDE} pixels a side, one size for every circle, and the number is
 * not taste.</b> It is the floor every circle was cut against: PDL 27.08.2026, „Poslušaću
 * preporuku 240", so a circle smaller than 240 real pixels cannot be chosen
 * ({@code SMALLEST_PIXELS}), and a cut of 240 is therefore never an enlargement of a crop
 * chosen under that rule. The largest circle a small one is drawn at is a competitor's card,
 * 7.5rem, so 120 CSS pixels and 240 on a screen of double density.
 *
 * <p><b>JPEG, and PNG only where the picture is see-through.</b> The platform writes both and
 * does not write WebP. A team's logo is often a shape on nothing, and a JPEG would fill the
 * nothing with a colour the circle behind it does not have, so whatever is see-through in the
 * cut goes out as PNG and keeps it.
 */
public final class SmallPicture {

	/** The side of every small picture, in pixels. See the head of this class. */
	public static final int SIDE = 240;

	/**
	 * How hard the JPEG is squeezed. My reasoning, not a recorded decision: measured on a
	 * photograph cut to {@value #SIDE}, 0.85 is where the file stops shrinking faster than the
	 * face loses detail, and the circle is drawn at half that size or less.
	 */
	static final float JPEG_QUALITY = 0.85f;

	/**
	 * The largest JPEG or PNG this cuts, in pixels.
	 *
	 * <p>A picture's bytes are capped at upload ({@link WhatAPictureIs#AT_MOST_BYTES}) and its
	 * pixels never were, and a flat colour five megabytes long unpacks to a picture of hundreds
	 * of millions of pixels. The production server gives the JVM some 350 MB of heap
	 * ({@code deploy/compose.prod.yml}). The platform's two readers decode only the square asked
	 * for, a row at a time (measured: a PNG of 8000 by 6000 cut in 128 MB of heap), but a
	 * progressive JPEG keeps its whole picture in native memory beside the heap while it is read.
	 * Twenty five million is a camera of 6000 by 4000; a telephone's default picture is twelve.
	 * Over it the picture is not cut, the log says so, and the circle on the screen falls back to
	 * the original ({@code frontend/src/components/Portrait.tsx}).
	 */
	static final long AT_MOST_PIXELS = 25_000_000L;

	/**
	 * The longest edge this cuts, in pixels, for every type. My reasoning, not a recorded decision,
	 * from a measurement of the security review of 19.12.2026: a PNG of 25 000 000 by 1 pixels is
	 * 97 KB, passes {@link #AT_MOST_PIXELS} (the product of its sides), and the PNG reader allocates
	 * its row buffers for the FULL width however small the region asked for, so one row of it is 75 MB
	 * and it failed to be cut in a heap of 192 MB (the production server has some 350 MB). The product
	 * does not bound a row; an edge does. 8000 is a camera of 8000 by 3125 and more than any picture
	 * a circle can use, and a real 25 MP picture (6000 by 4000) is far under it.
	 */
	static final int AT_MOST_EDGE = 8_000;

	/**
	 * The largest WebP this cuts, and it is six times smaller for a measured reason: the WebP
	 * reader holds the whole of a lossy picture as objects while it decodes it, about twenty
	 * bytes a pixel. Measured on this machine: four million pixels cut in 96 MB of heap, six
	 * million did not fit in 128 MB, and twelve did not fit in 200. A WebP is a picture saved off
	 * the web far more often than one off a camera, so four million is room enough, and over it
	 * the same fall back as above applies.
	 */
	static final long AT_MOST_WEBP_PIXELS = 4_000_000L;

	/** What came out: the bytes and what they are. */
	public record Cut(byte[] bytes, String mediaType) {
	}

	private SmallPicture() {
	}

	/**
	 * The circle of this picture, {@value #SIDE} pixels a side.
	 *
	 * @param original  the bytes of the picture as they were sent
	 * @param mediaType what {@link WhatAPictureIs#sniff} said they are, which V8 holds to one of
	 *                  three
	 * @param x         where the square sits across, 0 to 1
	 * @param y         where it sits down, 0 to 1
	 * @param diameter  its side as a share of the shorter edge, above 0 and up to 1
	 * @throws IOException when the bytes are not a picture this can read, or one larger than
	 *                     {@link #AT_MOST_PIXELS} or {@link #AT_MOST_WEBP_PIXELS}
	 */
	public static Cut of(byte[] original, String mediaType, BigDecimal x, BigDecimal y,
			BigDecimal diameter) throws IOException {
		return written(square(original, mediaType, x, y, diameter, SIDE));
	}

	/**
	 * THE SAME CIRCLE AT ANY SIDE, AND THE ONE PLACE A PORTRAIT IS DECODED FOR DRAWING.
	 *
	 * <p>{@link #of} asks it at {@value #SIDE} and writes what comes back; the card a profile is
	 * shared with ({@code CompetitorCard}) asks it at the side of its own circle and draws it. Both
	 * therefore stand on the same ceilings ({@link #AT_MOST_PIXELS}, {@link #AT_MOST_WEBP_PIXELS}),
	 * the same turning by EXIF and the same square the member set, and a second decoder of the
	 * member's bytes with a ceiling of its own is what this method exists to prevent.
	 *
	 * @param side how many pixels a side the square comes back at, upright and premultiplied
	 * @throws IOException for the reasons {@link #of} gives
	 */
	public static BufferedImage square(byte[] original, String mediaType, BigDecimal x,
			BigDecimal y, BigDecimal diameter, int side) throws IOException {
		ImageReader reader = readerFor(mediaType);

		try (ImageInputStream in = new MemoryCacheImageInputStream(
				new ByteArrayInputStream(original))) {
			reader.setInput(in, true, true);

			int width = reader.getWidth(0);
			int height = reader.getHeight(0);
			long pixels = pixelsIn(width, height, original, mediaType);

			if (pixels > ceilingOf(mediaType) || Math.max(width, height) > AT_MOST_EDGE) {
				throw new IOException(width + " by " + height + " (" + pixels
						+ " pixels in its largest frame) is more than this cuts");
			}

			int turn = "image/jpeg".equals(mediaType) ? orientationOf(original) : 1;
			Rectangle square = squareOf(turn, width, height, x, y, diameter);

			/* ONLY THE SQUARE IS DECODED, AND ONLY AS FINELY AS IT IS NEEDED. Twice the side
			   and no finer: the halving below then has real pixels to average over, and a
			   photograph of twelve million pixels is never held whole. */
			ImageReadParam param = reader.getDefaultReadParam();
			param.setSourceRegion(square);
			int step = Math.max(1, square.width / (2 * side));
			param.setSourceSubsampling(step, step, 0, 0);

			return scaled(upright(reader.read(0, param), turn), side);
		} finally {
			reader.dispose();
		}
	}

	/**
	 * THE WHOLE PICTURE, UPRIGHT AND PREMULTIPLIED, DECODED NO FINER THAN {@code workingPixels}.
	 *
	 * <p>For a sponsor's logo, which is never cut into a circle and is made small for two places of the front
	 * page ({@link SponsorLogoCut}). It is decoded HERE, beside {@link #square}, for the reason that method
	 * gives: one decoder of a sent picture, on the same ceilings ({@link #AT_MOST_PIXELS},
	 * {@link #AT_MOST_WEBP_PIXELS}) and the same turning by EXIF, and not a second one with a ceiling of its own.
	 *
	 * <p><b>Subsampled, so the picture that is decoded never has more than {@code workingPixels}</b>, for the reason
	 * {@link #square} decodes only twice its side: a logo of twenty five million pixels held whole is a hundred
	 * megabytes of a heap of some 350. That bounds the decoded picture and not the heap: the cut that follows
	 * ({@link SponsorLogoCut}) reads its pixels into an array and draws a smaller copy, so a few copies of the
	 * decoded picture stand at once.
	 *
	 * @param workingPixels the most pixels the decoded picture may have; the picture is read every n-th pixel
	 *                      across and down, the smallest n that keeps it at or under this
	 * @throws IOException for the reasons {@link #of} gives
	 */
	static BufferedImage whole(byte[] original, String mediaType, long workingPixels) throws IOException {
		ImageReader reader = readerFor(mediaType);

		try (ImageInputStream in = new MemoryCacheImageInputStream(
				new ByteArrayInputStream(original))) {
			reader.setInput(in, true, true);

			int width = reader.getWidth(0);
			int height = reader.getHeight(0);
			long pixels = pixelsIn(width, height, original, mediaType);

			if (pixels > ceilingOf(mediaType) || Math.max(width, height) > AT_MOST_EDGE) {
				throw new IOException(width + " by " + height + " (" + pixels
						+ " pixels in its largest frame) is more than this cuts");
			}

			int turn = "image/jpeg".equals(mediaType) ? orientationOf(original) : 1;
			ImageReadParam param = reader.getDefaultReadParam();
			int step = 1;

			while ((long) ceilingDiv(width, step) * ceilingDiv(height, step) > workingPixels) {
				step++;
			}

			param.setSourceSubsampling(step, step, 0, 0);

			return upright(reader.read(0, param), turn);
		} finally {
			reader.dispose();
		}
	}

	private static int ceilingDiv(int length, int step) {
		return (length + step - 1) / step;
	}

	/**
	 * A picture of any size, as JPEG or as PNG, by the rule {@link #written} keeps for a circle and for the reason
	 * it gives, with one more case where it is PNG: when the caller says the picture is a drawing. A logo sent as
	 * PNG or WebP is a drawing of flat colour and sharp edges, which JPEG blurs; one sent as JPEG already is
	 * one, and stays one.
	 *
	 * @param drawing whether to keep it PNG even where nothing in it can be seen through
	 */
	static Cut written(BufferedImage picture, boolean drawing) throws IOException {
		int width = picture.getWidth();
		int height = picture.getHeight();

		if (drawing || seeThrough(picture)) {
			return new Cut(encoded(drawn(picture, width, height, BufferedImage.TYPE_INT_ARGB), "png", null),
					"image/png");
		}

		return new Cut(encoded(drawn(picture, width, height, BufferedImage.TYPE_INT_RGB), "jpeg", squeezed()),
				"image/jpeg");
	}

	/**
	 * Down to the width and the height asked for, by halves while a half is still at least that big and then in
	 * one last step, as {@link #scaled(BufferedImage, int)} makes a square small.
	 */
	static BufferedImage scaled(BufferedImage picture, int width, int height) {
		BufferedImage now = picture;

		while (now.getWidth() / 2 >= width && now.getHeight() / 2 >= height) {
			now = drawn(now, now.getWidth() / 2, now.getHeight() / 2, BufferedImage.TYPE_INT_ARGB_PRE);
		}

		return drawn(now, width, height, BufferedImage.TYPE_INT_ARGB_PRE);
	}

	/**
	 * WHETHER THIS PICTURE IS LARGER THAN THE CUT TAKES, ASKED OF ITS HEADER AND OF NOTHING DECODED.
	 *
	 * <p>The routes a picture is sent through ask it before they keep one (PDL 23.11.2026, „Administracija
	 * sama podešava krug na članovoj slici", derived by the assistant from the review of PR 806 and
	 * recorded as such: „Slika veća od granica koje sečenje već ima (25 MP, a za WebP 4 MP) odbija se pri
	 * otpremanju postojećom rečenicom"). Until then a picture over the ceiling was
	 * taken, then never cut, and every circle that drew it fell back to the whole original, up to
	 * {@link WhatAPictureIs#AT_MOST_BYTES} a circle. <b>The ceiling has one home and it is here</b>:
	 * {@link #square} asks the same {@link #pixelsIn} against the same {@link #ceilingOf}, so a picture
	 * this lets through is one the cut takes, and the day the ceiling moves both move.
	 *
	 * <p><b>Only the header is read</b>: {@code getWidth} and {@code getHeight} parse the picture's
	 * own statement of its size, and the WebP's chunks are walked by {@link #largestFrameOf} without
	 * decoding, which is the whole point, since decoding is what the ceiling protects the heap from.
	 *
	 * <p><b>A header the reader cannot read is NOT answered „larger", and that is a boundary written
	 * down rather than a refusal invented.</b> The routes took such bytes before this existed (the
	 * type is the sniff's, by the first bytes, ADL A12a), the cut refuses them on its own when asked,
	 * and refusing them here would be a decision about a picture's readability that nobody made.
	 */
	public static boolean isLargerThanItCuts(byte[] original, String mediaType) {
		return headerSays(original, mediaType, ceilingOf(mediaType), AT_MOST_EDGE);
	}

	/**
	 * WHETHER THIS PICTURE CLAIMS MORE PIXELS THAN THE NUMBER ASKED, READ FROM ITS HEADER AND FROM NOTHING
	 * DECODED (IHDR of a PNG, the frame of a JPEG, the canvas and the frames of a WebP).
	 *
	 * <p>{@link #isLargerThanItCuts} asks it of the ceiling of the cut; a picture that is never cut, the proof
	 * of a run, asks it of a ceiling of its own (PDL, 28.11.2026: „Za sliku kao dokaz važi i granica od 100
	 * megapiksela (dimenzije iz zaglavlja), uz granicu od 5 MB; veća se odbija kao prevelika."). The same
	 * read, so the two cannot disagree about what a header says. <b>A header the reader cannot read is not
	 * answered „more"</b>, for the reason {@link #isLargerThanItCuts} gives.
	 */
	public static boolean claimsMoreThan(byte[] original, String mediaType, long pixels) {
		return headerSays(original, mediaType, pixels, Integer.MAX_VALUE);
	}

	/** The one header read: more pixels than {@code pixels}, or an edge longer than {@code edge}. */
	private static boolean headerSays(byte[] original, String mediaType, long pixels, int edge) {
		try {
			ImageReader reader = readerFor(mediaType);

			try (ImageInputStream in = new MemoryCacheImageInputStream(
					new ByteArrayInputStream(original))) {
				reader.setInput(in, true, true);

				int width = reader.getWidth(0);
				int height = reader.getHeight(0);

				return pixelsIn(width, height, original, mediaType) > pixels
						|| Math.max(width, height) > edge;
			} finally {
				reader.dispose();
			}
		} catch (IOException | RuntimeException unreadable) {
			return false;
		}
	}

	/**
	 * How many pixels the picture claims at its largest.
	 *
	 * <p>FOR A WEBP, THE LARGEST THING ITS CHUNKS SAY, NOT ONLY WHAT THE READER SAYS. The reader
	 * answers the canvas of an extended file (VP8X), and the picture inside may claim a frame far
	 * larger: review of PR 639 measured 626 bytes that say a canvas of 100 by 100 around a frame of
	 * 16383 by 16383, and an OutOfMemoryError on a heap of 350 MB. So the ceiling is asked of the
	 * largest of the two.
	 */
	private static long pixelsIn(int width, int height, byte[] original, String mediaType) {
		return Math.max((long) width * height,
				"image/webp".equals(mediaType) ? largestFrameOf(original) : 0);
	}

	/** The ceiling for the type: {@link #AT_MOST_WEBP_PIXELS} for a WebP, {@link #AT_MOST_PIXELS} else. */
	private static long ceilingOf(String mediaType) {
		return "image/webp".equals(mediaType) ? AT_MOST_WEBP_PIXELS : AT_MOST_PIXELS;
	}

	/**
	 * The reader for the type, asked by the type the row carries and not by sniffing again.
	 * The WebP reader is built by name rather than found through the registry, because the
	 * registry is filled from the class path of whichever thread touched it first, and a
	 * picture type that silently has no reader in one packaging and has one in another is
	 * exactly the gap this dependency exists to close.
	 */
	private static ImageReader readerFor(String mediaType) throws IOException {
		if ("image/webp".equals(mediaType)) {
			return new WebPImageReaderSpi().createReaderInstance();
		}

		return ImageIO.getImageReadersByMIMEType(mediaType).next();
	}

	/**
	 * Where the circle's square lies over the STORED picture, in its pixels.
	 *
	 * <p>The arithmetic is {@code frameOf}'s ({@code crop.ts}) on the picture as it is shown:
	 * the side is the diameter times the shorter edge, which turning does not change, and
	 * each offset is its fraction of the room left over in that direction. The square found
	 * there is then carried back to where it lies in the stored picture, which for a turned
	 * one is a different corner.
	 */
	static Rectangle squareOf(int turn, int width, int height, BigDecimal x, BigDecimal y,
			BigDecimal diameter) {
		boolean sideways = turn >= 5;
		int shownWidth = sideways ? height : width;
		int shownHeight = sideways ? width : height;
		int shorter = Math.min(width, height);
		int side = Math.max(1, pixels(diameter, shorter));
		int left = pixels(x, shownWidth - side);
		int top = pixels(y, shownHeight - side);

		return switch (turn) {
			case 2 -> new Rectangle(width - left - side, top, side, side);
			case 3 -> new Rectangle(width - left - side, height - top - side, side, side);
			case 4 -> new Rectangle(left, height - top - side, side, side);
			case 5 -> new Rectangle(top, left, side, side);
			case 6 -> new Rectangle(top, height - left - side, side, side);
			case 7 -> new Rectangle(width - top - side, height - left - side, side, side);
			case 8 -> new Rectangle(width - top - side, left, side, side);
			default -> new Rectangle(left, top, side, side);
		};
	}

	/** A share of a length, in whole pixels, rounded the way a person rounds. */
	private static int pixels(BigDecimal share, int length) {
		return share.multiply(BigDecimal.valueOf(length)).setScale(0, RoundingMode.HALF_UP)
				.intValueExact();
	}

	/**
	 * The stored square turned the way a browser shows it, premultiplied so that the halving
	 * below does not drag the colour of an invisible pixel into a visible edge.
	 *
	 * <p>Each case says which stored pixel lands on the shown pixel {@code (across, down)},
	 * for the eight orientations EXIF names (1 as stored, 2 mirrored, 3 half a turn, 4 flipped,
	 * 5 transposed, 6 a quarter turn clockwise, 7 transversed, 8 a quarter turn back).
	 */
	static BufferedImage upright(BufferedImage stored, int turn) {
		int width = stored.getWidth();
		int height = stored.getHeight();
		boolean sideways = turn >= 5;
		int shownWidth = sideways ? height : width;
		int shownHeight = sideways ? width : height;
		int[] from = stored.getRGB(0, 0, width, height, null, 0, width);
		int[] to = new int[from.length];

		for (int down = 0; down < shownHeight; down++) {
			for (int across = 0; across < shownWidth; across++) {
				int at = switch (turn) {
					case 2 -> down * width + (width - 1 - across);
					case 3 -> (height - 1 - down) * width + (width - 1 - across);
					case 4 -> (height - 1 - down) * width + across;
					case 5 -> across * width + down;
					case 6 -> (height - 1 - across) * width + down;
					case 7 -> (height - 1 - across) * width + (width - 1 - down);
					case 8 -> across * width + (width - 1 - down);
					default -> down * width + across;
				};
				to[down * shownWidth + across] = from[at];
			}
		}

		BufferedImage shown = new BufferedImage(shownWidth, shownHeight,
				BufferedImage.TYPE_INT_ARGB_PRE);
		shown.setRGB(0, 0, shownWidth, shownHeight, to, 0, shownWidth);
		return shown;
	}

	/**
	 * Down to the side asked for, by halves while a half is still at least that big and then in
	 * one last step. A single bilinear step from a thousand pixels to two hundred reads one
	 * pixel in five and throws the rest away; halving averages all of them.
	 */
	private static BufferedImage scaled(BufferedImage square, int side) {
		BufferedImage now = square;

		while (now.getWidth() / 2 >= side) {
			now = drawn(now, now.getWidth() / 2, now.getWidth() / 2, BufferedImage.TYPE_INT_ARGB_PRE);
		}

		return drawn(now, side, side, BufferedImage.TYPE_INT_ARGB_PRE);
	}

	private static BufferedImage drawn(BufferedImage from, int width, int height, int type) {
		BufferedImage to = new BufferedImage(width, height, type);
		Graphics2D pen = to.createGraphics();

		try {
			pen.setRenderingHint(RenderingHints.KEY_INTERPOLATION,
					RenderingHints.VALUE_INTERPOLATION_BILINEAR);
			pen.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
			pen.drawImage(from, 0, 0, width, height, null);
		} finally {
			pen.dispose();
		}

		return to;
	}

	/** As JPEG, unless something in it can be seen through; then as PNG, which keeps that. */
	private static Cut written(BufferedImage small) throws IOException {
		return written(small, false);
	}

	/** How hard a JPEG is squeezed, {@link #JPEG_QUALITY}, as a writer is told it. */
	private static ImageWriteParam squeezed() {
		ImageWriter jpeg = ImageIO.getImageWritersByFormatName("jpeg").next();
		ImageWriteParam squeeze = jpeg.getDefaultWriteParam();
		squeeze.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
		squeeze.setCompressionQuality(JPEG_QUALITY);
		jpeg.dispose();

		return squeeze;
	}

	private static boolean seeThrough(BufferedImage small) {
		int width = small.getWidth();

		for (int pixel : small.getRGB(0, 0, width, small.getHeight(), null, 0, width)) {
			if (pixel >>> 24 != 0xFF) {
				return true;
			}
		}

		return false;
	}

	/** In memory, never through the platform's temporary files. */
	private static byte[] encoded(BufferedImage image, String format, ImageWriteParam how)
			throws IOException {
		ImageWriter writer = ImageIO.getImageWritersByFormatName(format).next();
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();

		try (ImageOutputStream out = new MemoryCacheImageOutputStream(bytes)) {
			writer.setOutput(out);
			writer.write(null, new IIOImage(image, null, null), how);
		} finally {
			writer.dispose();
		}

		return bytes.toByteArray();
	}

	/**
	 * The most pixels any canvas or frame of this WebP claims, read off its chunks without
	 * decoding anything: {@code VP8X} (the canvas), {@code VP8 } and {@code VP8L} (a picture), and
	 * {@code ANMF} (a frame of an animation, and the pictures inside it). 0 for a file that ends
	 * before its chunks say what they promise, which the decoder then refuses on its own.
	 */
	static long largestFrameOf(byte[] webp) {
		try {
			return largestIn(webp, 12, webp.length);
		} catch (ArrayIndexOutOfBoundsException cutShort) {
			return 0;
		}
	}

	private static long largestIn(byte[] bytes, long from, long to) {
		long largest = 0;
		long at = from;

		while (at + 8 <= to) {
			int chunk = (int) at;
			String kind = new String(bytes, chunk, 4, java.nio.charset.StandardCharsets.ISO_8859_1);
			long size = littleEndian(bytes, chunk + 4, 4);
			int data = chunk + 8;
			long claimed = switch (kind) {
				case "VP8X" -> (littleEndian(bytes, data + 4, 3) + 1) * (littleEndian(bytes, data + 7, 3) + 1);
				case "VP8 " -> (littleEndian(bytes, data + 6, 2) & 0x3FFF)
						* (littleEndian(bytes, data + 8, 2) & 0x3FFF);
				case "VP8L" -> ((littleEndian(bytes, data + 1, 4) & 0x3FFF) + 1)
						* ((littleEndian(bytes, data + 1, 4) >> 14 & 0x3FFF) + 1);
				case "ANMF" -> Math.max(
						(littleEndian(bytes, data + 6, 3) + 1) * (littleEndian(bytes, data + 9, 3) + 1),
						largestIn(bytes, data + 16, Math.min(to, data + size)));
				default -> 0;
			};
			largest = Math.max(largest, claimed);
			at = Math.min(to, data + size + (size & 1));
		}

		return largest;
	}

	private static long littleEndian(byte[] bytes, int at, int count) {
		long value = 0;

		for (int one = count - 1; one >= 0; one--) {
			value = value << 8 | bytes[at + one] & 0xFF;
		}

		return value;
	}

	private static final byte[] EXIF = { 'E', 'x', 'i', 'f', 0, 0 };

	/**
	 * Which of the eight EXIF orientations a JPEG asks to be shown in, 1 when it asks for none.
	 *
	 * <p>Walks the segments before the picture data, finds the one that says {@code Exif},
	 * and reads tag {@code 0x0112} out of its first directory. Bytes that are not a marker between
	 * segments are skipped until one is ({@link #markerFrom}), as a decoder skips them, so a stray byte
	 * in front of the EXIF does not turn a picture that is shown turned into one that is not (ADL,
	 * 07.11.2026, and that a browser skips them the same way is my reasoning from the decoder, not
	 * something measured in a browser). Anything else it does not understand - a file cut short, a
	 * value outside one to eight - is „as stored", which is what a browser that cannot read the note
	 * does too.
	 */
	static int orientationOf(byte[] jpeg) {
		try {
			int at = 2;

			while (true) {
				at = markerFrom(jpeg, at);

				int marker = jpeg[at + 1] & 0xFF;

				if (marker == 0xDA || marker == 0xD9) {
					return 1;
				}

				if (marker == 0xFF) {
					at++;
				} else if (marker == 0x01 || marker >= 0xD0 && marker <= 0xD8) {
					at += 2;
				} else if (marker == 0xE1 && Arrays.equals(jpeg, at + 4, at + 10, EXIF, 0, EXIF.length)) {
					return orientationIn(jpeg, at + 10);
				} else {
					at += 2 + sixteen(jpeg, at + 2, false);
				}
			}
		} catch (ArrayIndexOutOfBoundsException cutShort) {
			return 1;
		}
	}

	/**
	 * Where the next marker is: the first {@code FF} at or after {@code from} whose next byte is not
	 * {@code 00}, which is how a decoder finds one after bytes it cannot place. Shared with
	 * {@link WithoutMetadata}, so that „where is the next segment" has one answer. A file with none
	 * answers its last index, which no caller can read a marker byte after.
	 */
	static int markerFrom(byte[] jpeg, int from) {
		int at = from;

		while (at + 1 < jpeg.length && ((jpeg[at] & 0xFF) != 0xFF || jpeg[at + 1] == 0)) {
			at++;
		}

		return at;
	}

	/**
	 * The orientation tag out of the first directory of a TIFF structure that starts at {@code tiff}, 1 when
	 * it names none. Shared with {@link WithoutMetadata}, which reads the same note out of a PNG or a WebP, so
	 * that „which way does this picture ask to be turned" has one reader. A structure cut short throws
	 * {@link ArrayIndexOutOfBoundsException}, which each caller answers as „as stored".
	 */
	static int orientationIn(byte[] bytes, int tiff) {
		boolean little = bytes[tiff] == 'I';
		int directory = tiff + thirtyTwo(bytes, tiff + 4, little);
		int entries = sixteen(bytes, directory, little);

		for (int one = 0; one < entries; one++) {
			int entry = directory + 2 + 12 * one;

			if (sixteen(bytes, entry, little) == 0x0112) {
				int said = sixteen(bytes, entry + 8, little);
				return said >= 1 && said <= 8 ? said : 1;
			}
		}

		return 1;
	}

	private static int sixteen(byte[] bytes, int at, boolean little) {
		int first = bytes[at] & 0xFF;
		int second = bytes[at + 1] & 0xFF;
		return little ? second << 8 | first : first << 8 | second;
	}

	private static int thirtyTwo(byte[] bytes, int at, boolean little) {
		int high = sixteen(bytes, little ? at + 2 : at, little);
		int low = sixteen(bytes, little ? at : at + 2, little);
		return high << 16 | low;
	}
}
