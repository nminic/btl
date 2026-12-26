package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;

import java.util.List;

import static com.btl.portal.domain.passport.StampPlace.Form.BANNER;
import static com.btl.portal.domain.passport.StampPlace.Form.CIRCLE;
import static com.btl.portal.domain.passport.StampPlace.Form.DOUBLE;
import static com.btl.portal.domain.passport.StampPlace.Form.OCTAGON;
import static com.btl.portal.domain.passport.StampPlace.Form.OVAL;
import static com.btl.portal.domain.passport.StampPlace.Form.ROUNDED;

/**
 * ONE PLACE FOR A STAMP ON THE PAGE, and the layouts of the accepted drawing for one to nine of them.
 *
 * <p>Frames may touch and cross; letters never do, which is what these numbers were set for. A banner is the one
 * prominent stamp (owner, 26.12.2026) and always carries the longest race; a page of one stamp has none.
 *
 * @param x     of the middle
 * @param y     of the middle, from the top of the picture in a post and from the fold and {@link #UNDER_THE_FOLD} in
 *              a story
 * @param angle in degrees, clockwise
 * @param scale how large everything in the stamp is drawn
 */
record StampPlace(Form form, double x, double y, double width, double height, double angle, double scale) {

	enum Form { BANNER, CIRCLE, DOUBLE, OCTAGON, OVAL, ROUNDED }

	/** Where the page of stamps begins in a story: the fold and the line of words under it. */
	private static final int UNDER_THE_FOLD = 938 + 72;

	private static final List<List<StampPlace>> FEED = List.of(
			List.of(at(CIRCLE, 540, 350, 470, 470, -8, 1.95)),
			List.of(at(CIRCLE, 290, 318, 390, 390, -9, 1.6),
					at(BANNER, 735, 400, 500, 250, 5, 1.4)),
			List.of(at(CIRCLE, 235, 275, 330, 330, -9, 1.36),
					at(BANNER, 710, 218, 560, 236, 3, 1.3),
					at(ROUNDED, 640, 486, 520, 196, -4, 1.18)),
			List.of(at(CIRCLE, 205, 250, 296, 296, -9, 1.23),
					at(BANNER, 672, 200, 510, 206, 3, 1.2),
					at(ROUNDED, 310, 496, 456, 180, -4, 1.1),
					at(CIRCLE, 830, 456, 292, 292, 8, 1.21)),
			List.of(at(CIRCLE, 186, 232, 264, 264, -10, 1.08),
					at(BANNER, 542, 194, 452, 194, 3, 1.12),
					at(CIRCLE, 894, 256, 264, 264, 9, 1.08),
					at(ROUNDED, 278, 496, 424, 168, -4, 1),
					at(OCTAGON, 726, 492, 424, 168, 3.5, 1)),
			List.of(at(CIRCLE, 182, 226, 258, 258, -10, 1.05),
					at(BANNER, 538, 194, 446, 192, 2.5, 1.12),
					at(CIRCLE, 900, 232, 256, 256, 9, 1.04),
					at(OVAL, 248, 474, 388, 206, -5, 1.04),
					at(ROUNDED, 592, 406, 336, 156, -3, 1),
					at(OCTAGON, 838, 530, 372, 150, 2.5, 0.97)),
			List.of(at(CIRCLE, 172, 220, 246, 246, -11, 1.01),
					at(BANNER, 490, 184, 420, 180, 2.5, 1.08),
					at(OCTAGON, 862, 184, 336, 156, -4.5, 0.96),
					at(OVAL, 488, 356, 396, 176, -4, 1),
					at(CIRCLE, 900, 380, 250, 250, 9, 1.02),
					at(DOUBLE, 232, 502, 362, 158, 4, 0.98),
					at(ROUNDED, 612, 524, 376, 152, -2.5, 0.98)),
			List.of(at(BANNER, 266, 190, 424, 184, -3, 1.1),
					at(CIRCLE, 580, 206, 222, 222, 8, 0.93),
					at(OCTAGON, 858, 186, 342, 164, 3, 0.98),
					at(CIRCLE, 180, 446, 258, 258, -9, 1.05),
					at(DOUBLE, 478, 396, 330, 144, -4, 0.95),
					at(OVAL, 838, 354, 376, 174, -3, 1),
					at(ROUNDED, 476, 538, 346, 144, 3, 0.95),
					at(OCTAGON, 842, 526, 372, 156, 2, 0.98)),
			List.of(at(BANNER, 268, 188, 430, 186, -3, 1.1),
					at(CIRCLE, 582, 206, 220, 220, 9, 0.92),
					at(OCTAGON, 858, 186, 342, 166, 3, 0.98),
					at(DOUBLE, 206, 340, 306, 132, 3.5, 0.9),
					at(OVAL, 836, 356, 384, 178, -4, 1),
					at(ROUNDED, 502, 390, 334, 146, -3.5, 0.94),
					at(CIRCLE, 166, 496, 222, 222, -10, 0.93),
					at(DOUBLE, 460, 538, 362, 146, 2.5, 0.95),
					at(OCTAGON, 842, 526, 372, 156, 2, 0.98)));

	private static final List<List<StampPlace>> STORY = List.of(
			List.of(at(CIRCLE, 540, 420, 680, 680, -8, 2.83)),
			List.of(at(CIRCLE, 330, 245, 460, 460, -9, 1.9),
					at(BANNER, 630, 650, 760, 340, 4, 1.8)),
			List.of(at(CIRCLE, 232, 215, 366, 366, -9, 1.5),
					at(ROUNDED, 724, 178, 580, 250, 3, 1.45),
					at(BANNER, 540, 600, 780, 310, -3.5, 1.75)),
			List.of(at(CIRCLE, 226, 205, 350, 350, -9, 1.45),
					at(BANNER, 718, 170, 570, 240, 3, 1.4),
					at(ROUNDED, 330, 600, 530, 240, -4, 1.35),
					at(CIRCLE, 806, 540, 400, 400, 8, 1.65)),
			List.of(at(CIRCLE, 216, 190, 326, 326, -9, 1.35),
					at(BANNER, 710, 145, 580, 224, 2.5, 1.35),
					at(ROUNDED, 322, 462, 520, 206, -3, 1.25),
					at(CIRCLE, 812, 440, 336, 336, 8, 1.38),
					at(OCTAGON, 500, 742, 580, 206, 2, 1.3)),
			List.of(at(CIRCLE, 210, 180, 316, 316, -10, 1.3),
					at(BANNER, 704, 134, 590, 216, 2.5, 1.32),
					at(ROUNDED, 318, 444, 514, 200, -3, 1.22),
					at(CIRCLE, 812, 426, 336, 336, 9, 1.38),
					at(OCTAGON, 296, 716, 480, 206, 3, 1.22),
					at(OVAL, 782, 730, 484, 230, -4, 1.25)),
			List.of(at(CIRCLE, 200, 168, 294, 294, -10, 1.21),
					at(BANNER, 690, 124, 606, 204, 2, 1.28),
					at(OVAL, 752, 330, 496, 210, -3, 1.2),
					at(DOUBLE, 266, 406, 424, 184, 3.5, 1.12),
					at(OCTAGON, 284, 600, 456, 186, -3, 1.14),
					at(CIRCLE, 786, 590, 312, 312, 8, 1.28),
					at(ROUNDED, 452, 786, 620, 172, 1.5, 1.15)),
			List.of(at(CIRCLE, 196, 166, 288, 288, -9, 1.19),
					at(BANNER, 688, 122, 606, 204, 2, 1.28),
					at(OVAL, 752, 324, 496, 210, -3, 1.2),
					at(DOUBLE, 264, 404, 420, 182, 3.5, 1.12),
					at(OCTAGON, 272, 594, 440, 186, -3, 1.12),
					at(CIRCLE, 770, 566, 296, 296, 8, 1.22),
					at(DOUBLE, 290, 782, 470, 184, 2.5, 1.15),
					at(ROUNDED, 776, 784, 480, 176, -2, 1.16)),
			List.of(at(CIRCLE, 196, 166, 288, 288, -9, 1.19),
					at(BANNER, 688, 122, 606, 204, 2, 1.28),
					at(OVAL, 752, 322, 496, 210, -3, 1.2),
					at(DOUBLE, 264, 404, 420, 182, 3.5, 1.12),
					at(OCTAGON, 266, 594, 430, 186, -3, 1.12),
					at(CIRCLE, 622, 572, 276, 276, 8, 1.14),
					at(CIRCLE, 892, 548, 262, 262, -9, 1.08),
					at(DOUBLE, 290, 782, 470, 184, 2.5, 1.15),
					at(ROUNDED, 776, 780, 480, 184, -3, 1.18)));

	/** The places for so many stamps. */
	static List<StampPlace> of(Format format, int stamps) {
		if (format == Format.FEED) {
			return FEED.get(stamps - 1);
		}

		return STORY.get(stamps - 1).stream().map(one -> new StampPlace(one.form, one.x, one.y + UNDER_THE_FOLD,
				one.width, one.height, one.angle, one.scale)).toList();
	}

	double area() {
		return width * height;
	}

	private static StampPlace at(Form form, double x, double y, double width, double height, double angle,
			double scale) {
		return new StampPlace(form, x, y, width, height, angle, scale);
	}
}
