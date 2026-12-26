package com.btl.portal.domain.calendar;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GrantKeyTest {

	private static final GrantKey KEY = keyOf(1);

	private static final String GRANT = "1//0g-dozvola-ž";

	private static GrantKey keyOf(int filled) {
		byte[] bytes = new byte[GrantKey.BYTES];
		Arrays.fill(bytes, (byte) filled);

		return new GrantKey(" " + Base64.getEncoder().encodeToString(bytes) + "\n");
	}

	@Test
	void whatWasSealedOpensForItsOwnMemberAndUnderItsOwnKeyAlone() {
		String sealed = KEY.seal(GRANT, 7);

		assertThat(KEY.open(sealed, 7)).contains(GRANT);
		assertThat(KEY.open(sealed, 8)).as("in another member's row").isEmpty();
		assertThat(keyOf(2).open(sealed, 7)).as("under another key").isEmpty();
	}

	@Test
	void theSealSaysNothingAndIsAnotherOneEveryTime() {
		String sealed = KEY.seal(GRANT, 7);

		assertThat(sealed).matches("v1\\.[A-Za-z0-9_-]+").isNotEqualTo(KEY.seal(GRANT, 7));
		assertThat(new String(Base64.getUrlDecoder().decode(sealed.substring(3)), StandardCharsets.UTF_8))
				.doesNotContain("dozvola");
	}

	@Test
	void whatWasChangedOrCutDoesNotOpen() {
		byte[] all = Base64.getUrlDecoder().decode(KEY.seal(GRANT, 7).substring(3));
		all[all.length - 1] ^= 1;

		assertThat(KEY.open("v1." + Base64.getUrlEncoder().withoutPadding().encodeToString(all), 7)).isEmpty();
		assertThat(KEY.open("v1.AAAA", 7)).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "  ", "a word typed by hand", "AAAA",
			"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="})
	void aKeyOfAnotherLengthIsNone(String written) {
		assertThat(new GrantKey(written).isSet()).isFalse();
		assertThat(KEY.isSet()).isTrue();
	}

	@Test
	void theKeyIsNeverPrintedAndAWayThisMachineDoesNotKnowIsSaid() {
		assertThat(KEY).hasToString("GrantKey[set=true]");
		assertThatThrownBy(() -> KEY.seal(GRANT, 7, "NoSuchCipher")).isInstanceOf(IllegalStateException.class)
				.hasMessage("NoSuchCipher is not on this machine");
	}
}
