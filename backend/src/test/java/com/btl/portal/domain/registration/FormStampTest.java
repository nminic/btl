package com.btl.portal.domain.registration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FormStampTest {

	private static final String SECRET = "an-invented-secret-of-thirty-two-chars";

	private static final Instant WHEN = Instant.parse("2026-12-27T10:15:30.123Z");

	@Test
	void aStampReadsBackTheMomentItWasMadeFromEvenByAnotherServerWithTheSameSecret() {
		String stamp = new FormStamp(SECRET).openedAt(WHEN);

		assertThat(new FormStamp(SECRET).read(stamp)).contains(WHEN);
		assertThat(new FormStamp("  " + SECRET + "  ").read(stamp)).contains(WHEN);
	}

	@Test
	void aStampOfAnotherSecretIsNotOneOfOurs() {
		String stamp = new FormStamp(SECRET).openedAt(WHEN);

		assertThat(new FormStamp(SECRET + "x").read(stamp)).isEmpty();
	}

	@Test
	void withNoSecretTheKeyIsTheServersOwnAndNoOtherServersReadsIt() {
		FormStamp one = new FormStamp("");
		String stamp = one.openedAt(WHEN);

		assertThat(one.read(stamp)).contains(WHEN);
		assertThat(new FormStamp("").read(stamp)).isEmpty();
	}

	@Test
	void aSecretTooShortToBeOneIsNotTheKey() {
		String short31 = "a".repeat(31);
		String stamp = new FormStamp(short31).openedAt(WHEN);

		assertThat(new FormStamp(short31).read(stamp)).isEmpty();
		assertThat(new FormStamp("a".repeat(32)).read(new FormStamp("a".repeat(32)).openedAt(WHEN))).contains(WHEN);
	}

	@Test
	void theMomentCannotBeMovedWithoutTheSignatureSayingSo() {
		FormStamp stamp = new FormStamp(SECRET);
		String written = stamp.openedAt(WHEN);
		String earlier = (WHEN.toEpochMilli() - 60_000) + written.substring(written.indexOf('.'));

		assertThat(stamp.read(earlier)).isEmpty();
	}

	/** The same secret signs other things; only what was signed as this form's opening is read here. */
	@ParameterizedTest
	@ValueSource(strings = {"", "my-calendar:"})
	void aSignatureOfTheSameSecretMadeForSomethingElseIsNotRead(String purpose) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));

		long millis = WHEN.toEpochMilli();
		String elsewhere = millis + "." + Base64.getUrlEncoder().withoutPadding()
				.encodeToString(mac.doFinal((purpose + millis).getBytes(StandardCharsets.UTF_8)));

		assertThat(new FormStamp(SECRET).read(elsewhere)).isEmpty();
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = {"", "1", "1.", ".abc", "abc.def", "-1.abc", "1234567890123456789.abc", "1.a b"})
	void whatIsNotAStampIsNotRead(String written) {
		assertThat(new FormStamp(SECRET).read(written)).isEmpty();
	}

	@Test
	void anAlgorithmThisMachineHasNotIsSaidAndNotSwallowed() {
		assertThatThrownBy(() -> new FormStamp(SECRET).signed(1, "HmacNothing"))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("HmacNothing");
	}
}
