package com.btl.portal.domain.visits;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class FacebookPostTest {

	private static final LocalDate TODAY = LocalDate.of(2027, 3, 20);

	@Test
	void theMarkIsTheDayOfThePostAndALetterForAnotherOneThatDay() {
		assertThat(FacebookPost.of("270314", TODAY)).contains(new FacebookPost("270314", LocalDate.of(2027, 3, 14)));
		assertThat(FacebookPost.of("270314b", TODAY)).contains(new FacebookPost("270314b", LocalDate.of(2027, 3, 14)));
	}

	@Test
	void aPostOfTodayIsOneAndAPostOfTomorrowIsNot() {
		assertThat(FacebookPost.of("270320", TODAY)).isPresent();
		assertThat(FacebookPost.of("270321", TODAY)).isEmpty();
	}

	@Test
	void aPostIsFollowedForFourHundredDaysAndNoLonger() {
		assertThat(FacebookPost.of("260213", TODAY)).as("four hundred days ago").isPresent();
		assertThat(FacebookPost.of("260212", TODAY)).isEmpty();
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = {"", "270230", "271301", "270300", "27031", "2703144", "270314B", "270314bb", "270314 ", "nova-godina"})
	void whatIsNotTheMarkOfADayIsNoPost(String said) {
		assertThat(FacebookPost.of(said, TODAY)).isEmpty();
	}
}
