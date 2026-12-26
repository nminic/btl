package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarSecret;
import com.btl.portal.domain.token.SecretToken;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE SERVER BEFORE THE SECRET IS WRITTEN ON IT: it is up, it makes and shows no address, and an address that was made
 * before goes on opening its calendar.
 */
@TestPropertySource(properties = "btl.calendar.secret=")
@ExtendWith(OutputCaptureExtension.class)
class TheServerWithoutTheCalendarSecretTest extends ACalendarOfACase {

	private static final String NONE_CAN_BE_MADE = "{\"reason\":\"noAddressCanBeMade\"}";

	@Test
	void noAddressIsMadeAndHeIsToldWhy() throws Exception {
		assertThat(hisCalendar(THE_ASKER).getContentAsString())
				.isEqualTo("{\"active\":true,\"contents\":null,\"address\":null,\"canMakeAnAddress\":false}");

		MockHttpServletResponse refused = chooses(THE_ASKER, "mine");

		assertThat(refused.getStatus()).isEqualTo(503);
		assertThat(refused.getContentAsString()).isEqualTo(NONE_CAN_BE_MADE);
		assertThat(db.sql("select count(*) from calendar_address").query(Long.class).single()).isZero();
		assertThat(chooses(NEVER_PAID, "mine").getStatus()).as("who he is comes first").isEqualTo(404);
	}

	@Test
	void anAddressMadeBeforeGoesOnAndMayBeSetButNotReplaced() throws Exception {
		String salt = SecretToken.fresh().secret();
		String made = new CalendarSecret("the-secret-this-server-had-before-it").addressOf(salt).orElseThrow();
		db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash) values (?, 'mine', ?, ?)")
				.params(idOf(ASKER), salt, SecretToken.hashOf(made)).update();

		MockHttpServletResponse refused = asksForANewAddress(THE_ASKER);

		assertThat(refused.getStatus()).isEqualTo(503);
		assertThat(refused.getContentAsString()).isEqualTo(NONE_CAN_BE_MADE);
		assertThat(chooses(THE_ASKER, "whole").getContentAsString())
				.isEqualTo("{\"active\":true,\"contents\":\"whole\",\"address\":null,\"canMakeAnAddress\":false}");
		assertThat(eventsAt(PORTAL + "/api/my-calendar/" + made)).containsKeys(othersEvent, hisEvent);
	}

	@Test
	void itSaysSoOnceAndNeverTheValue(CapturedOutput printed) {
		CalendarSecretOfTheServer server = new CalendarSecretOfTheServer();

		/* counted from here, because the server of these cases said it once already while it was coming up */
		int before = printed.getAll().length();

		assertThat(server.calendarSecret("x".repeat(32)).isSet()).isTrue();
		assertThat(printed.getAll().substring(before)).isEmpty();

		assertThat(server.calendarSecret("").isSet()).isFalse();
		assertThat(printed.getAll().substring(before)).containsOnlyOnce("btl.calendar.secret is not set");

		assertThat(server.calendarSecret("prekratka-tajna").isSet()).isFalse();
		assertThat(printed.getAll().substring(before)).containsOnlyOnce("btl.calendar.secret is shorter than 32 characters")
				.doesNotContain("prekratka");
	}
}
