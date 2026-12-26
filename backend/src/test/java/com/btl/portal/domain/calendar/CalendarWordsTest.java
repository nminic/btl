package com.btl.portal.domain.calendar;

import com.btl.portal.domain.mail.MailLanguage;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.Locale;
import java.util.ResourceBundle;

import static org.assertj.core.api.Assertions.assertThat;

/** Both files carry exactly the words the code reads, and the one with a number in it has a place for the number. */
class CalendarWordsTest {

	@ParameterizedTest
	@EnumSource(MailLanguage.class)
	void theFileOfEachLanguageCarriesExactlyTheseWords(MailLanguage language) {
		ResourceBundle words = ResourceBundle.getBundle("calendar/" + language.code(), Locale.ROOT);

		assertThat(words.keySet()).containsExactlyInAnyOrder(CalendarWords.NAME, CalendarWords.ASCENT);
		assertThat(words.getString(CalendarWords.ASCENT)).containsOnlyOnce("{0}");
		assertThat(words.getString(CalendarWords.NAME)).isNotBlank().doesNotContain("{");
	}
}
