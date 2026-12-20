package com.btl.portal.domain.photo;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE LONGEST EDGE OF A PICTURE IS BOUNDED AS WELL AS ITS PIXELS (security review of 19.12.2026).
 *
 * <p>A PNG of 25 000 000 by 1 is 97 KB and 25 000 000 pixels, so the product ceiling takes it, while the PNG
 * reader allocates a row buffer for the full width. Every picture here is a header only, which is the point:
 * the answer must come from the header, before anything is decoded.
 */
class NoLongEdgeTest {

	private static final BigDecimal HALF = new BigDecimal("0.5");

	@Test
	void aVeryWideAndAVeryTallPictureAreLargerThanTheCutTakes() {
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(25_000_000, 1), "image/png")).isTrue();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(1, 25_000_000), "image/png")).isTrue();
	}

	@Test
	void theEdgeIsHeldOnEachSideOfItAndForEachAxis() {
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(8_000, 1), "image/png")).isFalse();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(8_001, 1), "image/png")).isTrue();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(1, 8_000), "image/png")).isFalse();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(1, 8_001), "image/png")).isTrue();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.jpeg(8_000, 1), "image/jpeg")).isFalse();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.jpeg(8_001, 1), "image/jpeg")).isTrue();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.jpeg(1, 8_001), "image/jpeg")).isTrue();
	}

	@Test
	void anOrdinaryPictureStillPassesTheDoor() {
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.png(6_000, 4_000), "image/png")).isFalse();
		assertThat(SmallPicture.isLargerThanItCuts(PicturesOfASize.jpeg(4_000, 3_000), "image/jpeg")).isFalse();
	}

	@Test
	void theCutRefusesALongEdgeFromTheHeaderAndTakesOneOnTheEdge() throws IOException {
		assertThatThrownBy(() -> SmallPicture.of(PicturesOfASize.png(25_000_000, 1), "image/png", HALF, HALF,
				BigDecimal.ONE)).isInstanceOf(IOException.class).hasMessageContaining("25000000 by 1");
		assertThatThrownBy(() -> SmallPicture.of(PicturesOfASize.png(1, 25_000_000), "image/png", HALF, HALF,
				BigDecimal.ONE)).isInstanceOf(IOException.class).hasMessageContaining("1 by 25000000");
		/* On the edge it is not refused for its size: a header without pixels fails later, and not by this message. */
		assertThatThrownBy(() -> SmallPicture.of(PicturesOfASize.png(8_000, 1), "image/png", HALF, HALF,
				BigDecimal.ONE)).hasMessageNotContaining("is more than this cuts");
	}

	@Test
	void theProofOfARunIsNotHeldToTheEdge() {
		assertThat(SmallPicture.claimsMoreThan(PicturesOfASize.png(25_000_000, 1), "image/png", 100_000_000L))
				.isFalse();
	}
}
