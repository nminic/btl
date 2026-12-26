package com.btl.portal.web;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * HOW OFTEN ONE MEMBER MAY MAKE THE PORTAL WRITE TO GOOGLE, at the number the portal ships with: the setting is read out of
 * {@code src/main/resources} and put back over the test-wide one, the shape {@link AttemptsAtTheDoorTest} has. The numbers
 * below are written out, so a change of the shipped one is met here.
 */
class GoogleCalendarAttemptsTest extends AGoogleCalendarOfACase {

	private static final String SETTING = "btl.attempts.google-calendar-per-hour";

	private static final String A_START = "{\"what\":\"all\",\"language\":\"sr\"}";

	@DynamicPropertySource
	static void theNumberThePortalShipsWith(DynamicPropertyRegistry settings) throws IOException {
		Properties shipped = new Properties();

		try (Reader reading = Files.newBufferedReader(Path.of("src", "main", "resources", "application.properties"))) {
			shipped.load(reading);
		}

		assertThat(shipped.getProperty(SETTING)).isNotNull();
		settings.add(SETTING, () -> shipped.getProperty(SETTING));
	}

	private static MockHttpServletRequestBuilder changingTo(String what) {
		return put("/api/me/google-calendar").contentType(MediaType.APPLICATION_JSON).content("{\"what\":\"" + what + "\"}");
	}

	private void isToldToWait(MockHttpServletRequestBuilder asking) throws Exception {
		MockHttpServletResponse answered = as(THE_ASKER, asking);

		assertThat(answered.getStatus() + answered.getContentAsString()).isEqualTo("429{\"reason\":\"tooManyAttempts\"}");
		assertThat(answered.getHeader(HttpHeaders.RETRY_AFTER)).isEqualTo("3600");
	}

	/** Connecting and changing are one count, and it is his: the other member, who has his own calendar, is let in. */
	@Test
	void theTwentyFirstInAnHourIsRefusedAndNobodyElsesIs() throws Exception {
		for (int i = 0; i < 5; i++) {
			assertThat(as(THE_ASKER, starting(A_START)).getStatus()).isEqualTo(200);
		}

		assertThat(as(THE_ASKER, starting("{}")).getStatus()).as("says nothing, so it asks for nothing").isEqualTo(400);
		stands(ASKER, "mine", HIS_PERMISSION, "njegov@group");

		for (int i = 0; i < 15; i++) {
			assertThat(as(THE_ASKER, changingTo(i % 2 == 0 ? "all" : "mine")).getStatus()).isEqualTo(200);
		}

		isToldToWait(changingTo("mine"));
		isToldToWait(starting(A_START));
		assertThat(column("contents", ASKER)).as("the choice is as it was").isEqualTo("all");

		assertThat(as(THE_ASKER, get("/api/me/google-calendar")).getStatus()).isEqualTo(200);
		assertThat(as(THE_ASKER, delete("/api/me/google-calendar")).getStatus()).as("and he may take it off").isEqualTo(204);
		assertThat(as(THE_OTHER, changingTo("all")).getStatus()).isEqualTo(200);
	}
}
