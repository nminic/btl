package com.btl.portal.domain.calendar;

import com.btl.portal.domain.mail.MailLanguage;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.List;
import java.util.Locale;
import java.util.ResourceBundle;

import static org.assertj.core.api.Assertions.assertThat;

/** Both files carry exactly the words the code reads, and each that carries a figure has a place for it. */
class CalendarWordsTest {

	@ParameterizedTest
	@EnumSource(MailLanguage.class)
	void theFileOfEachLanguageCarriesExactlyTheseWords(MailLanguage language) {
		ResourceBundle words = ResourceBundle.getBundle("calendar/" + language.code(), Locale.ROOT);

		assertThat(words.keySet()).containsExactlyInAnyOrder(CalendarWords.NAME, CalendarWords.ASCENT, CalendarWords.START,
				CalendarWords.LIMIT, CalendarWords.DAY);

		for (String withAPlace : List.of(CalendarWords.ASCENT, CalendarWords.START, CalendarWords.LIMIT, CalendarWords.DAY)) {
			assertThat(words.getString(withAPlace)).containsOnlyOnce("{0}");
		}

		assertThat(words.getString(CalendarWords.DAY)).containsOnlyOnce("{1}");
		assertThat(words.getString(CalendarWords.NAME)).isNotBlank().doesNotContain("{");
	}
}
