package com.btl.portal.web;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE SWITCH OF THE VISITS TAKES „true" OR „false" AND NOTHING ELSE (review of PR 1092), and says what it was told and
 * where it is written. Both places that read it are asked.
 */
class TheSwitchOfTheVisitsSaysTrueOrFalseTest {

	@Test
	void trueCountsAndFalseDoesNot() {
		assertThat(new VisitCounter(null, Clock.systemUTC(), "true").isCounting()).isTrue();
		assertThat(new VisitCounter(null, Clock.systemUTC(), "false").isCounting()).isFalse();
	}

	/** „on", „yes" and „1" are what a boolean setting would have taken for a yes. */
	@ParameterizedTest
	@ValueSource(strings = {"on", "yes", "1", "0", "off", "TRUE", "True", " true", "da", ""})
	void anyOtherWordStopsTheStartAndIsNamed(String word) {
		assertThatThrownBy(() -> new VisitCounter(null, Clock.systemUTC(), word))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("\"" + word + "\"")
				.hasMessageContaining("PROD_VISITS_COUNTING");
		assertThatThrownBy(() -> new VisitsApi(null, Clock.systemUTC(), word))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("btl.visits.counting");
	}
}
