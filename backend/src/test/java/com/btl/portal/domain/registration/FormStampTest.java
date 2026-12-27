package com.btl.portal.domain.registration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Instant;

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
