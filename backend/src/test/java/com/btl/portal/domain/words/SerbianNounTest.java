package com.btl.portal.domain.words;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.api.Test;

class SerbianNounTest {

	/* The last digit and the teens, on both sides of every bound, and past a hundred. */
	@ParameterizedTest
	@CsvSource({ "0,OTHER", "1,ONE", "2,FEW", "4,FEW", "5,OTHER", "10,OTHER", "11,OTHER", "12,OTHER", "14,OTHER",
			"15,OTHER", "20,OTHER", "21,ONE", "22,FEW", "24,FEW", "25,OTHER", "101,ONE", "111,OTHER", "112,OTHER",
			"122,FEW" })
	void choosesTheFormOfAWholeNumber(long count, SerbianNoun form) {
		assertThat(SerbianNoun.of(count)).isEqualTo(form);
	}

	@Test
	void readsTheDecimalsOfAFigureAndRefusesOneThatHasNone() {
		assertThat(SerbianNoun.beside("21,00")).isEqualTo(SerbianNoun.OTHER);
		assertThat(SerbianNoun.beside("12,01")).isEqualTo(SerbianNoun.ONE);
		assertThat(SerbianNoun.beside("5,22")).isEqualTo(SerbianNoun.FEW);
		assertThatThrownBy(() -> SerbianNoun.beside("21")).isInstanceOf(IllegalArgumentException.class);
	}
}
