package com.btl.portal.domain.passport;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/** THE WORDS OF THE PASSPORT, and the counts in both languages. */
class WhatAPassportSaysTest {

	@ParameterizedTest
	@CsvSource({"1, 23, 1 država · 23 mesta, 1 country · 23 places",
			"2, 21, 2 države · 21 mesto, 2 countries · 21 places", "1, 1, 1 država · 1 mesto, 1 country · 1 place", "2, 2, 2 države · 2 mesta, 2 countries · 2 places",
			"4, 5, 4 države · 5 mesta, 4 countries · 5 places", "5, 11, 5 država · 11 mesta, 5 countries · 11 places",
			"21, 21, 21 država · 21 mesto, 21 countries · 21 places",
			"12, 1234, 12 država · 1.234 mesta, '12 countries · 1,234 places'"})
	void theCountriesAndTheTownsAreCounted(long countries, long towns, String serbian, String english) {
		assertThat(WhatAPassportSays.SERBIAN.visited(countries, towns)).isEqualTo(serbian);
		assertThat(WhatAPassportSays.ENGLISH.visited(countries, towns)).isEqualTo(english);
	}

	@Test
	void aDayIsWrittenAsThePortalWritesOne() {
		LocalDate day = LocalDate.of(2010, 5, 8);

		assertThat(WhatAPassportSays.SERBIAN.day(day)).isEqualTo("8. 5. 2010.");
		assertThat(WhatAPassportSays.ENGLISH.day(day)).isEqualTo("08/05/2010");
	}

	@Test
	void aLanguageIsNamedByItsCodeAndThereAreTwo() {
		assertThat(WhatAPassportSays.of("sr")).contains(WhatAPassportSays.SERBIAN);
		assertThat(WhatAPassportSays.of("en")).contains(WhatAPassportSays.ENGLISH);
		assertThat(WhatAPassportSays.of("de")).isEmpty();
		assertThat(WhatAPassportSays.SERBIAN.code()).isEqualTo("sr");
		assertThat(WhatAPassportSays.ENGLISH.code()).isEqualTo("en");
	}

	/** „Možda bolje Elektronska verzija" (owner, 26.12.2026), and the English the coordinator gave for it. */
	@Test
	void theCodeIsLabelledAsTheOwnerSaid() {
		assertThat(WhatAPassportSays.SERBIAN.electronicVersion).isEqualTo("Elektronska verzija");
		assertThat(WhatAPassportSays.ENGLISH.electronicVersion).isEqualTo("Digital version");
	}
}
