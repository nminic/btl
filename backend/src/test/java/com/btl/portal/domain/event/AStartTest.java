package com.btl.portal.domain.event;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;

class AStartTest {

	@ParameterizedTest
	@ValueSource(strings = {"", "00:00", "09:00", "19:59", "23:59"})
	void anHourOrNothingIsShaped(String sent) {
		assertThat(AStart.isShaped(sent)).isTrue();
	}

	@ParameterizedTest
	@ValueSource(strings = {" ", "9:00", "9.00", "09.00", "24:00", "09:60", "09:00:00", "09:00Z", "09:00\n", "devet"})
	void anythingElseIsNot(String sent) {
		assertThat(AStart.isShaped(sent)).isFalse();
	}

	@Test
	void nothingWrittenAndNothingSentAreBothNoHour() {
		assertThat(AStart.of("09:05")).isEqualTo(LocalTime.of(9, 5));
		assertThat(AStart.of(AStart.NOT_WRITTEN)).isNull();
		assertThat(AStart.of(null)).isNull();
	}
}
