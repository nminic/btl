package com.btl.portal.web;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** THE SERVER BEFORE GOOGLE KNOWS IT, which is every developer's machine as well: it is up, and does not offer it. */
class TheServerWithoutTheGoogleSettingsTest extends ACalendarOfACase {

	@Autowired
	private GoogleCalendarsAreKept kept;

	@Test
	void itIsNotOfferedAndCannotBeStarted() throws Exception {
		assertThat(as(THE_ASKER, get("/api/me/google-calendar")).getContentAsString())
				.isEqualTo("{\"available\":false,\"state\":\"none\",\"what\":\"all\",\"lastWritten\":null}");
		assertThat(as(THE_ASKER, post("/api/me/google-calendar/start").contentType(MediaType.APPLICATION_JSON)
				.content("{\"what\":\"all\",\"language\":\"sr\"}")).getStatus()).isEqualTo(503);
		assertThat(db.sql("select count(*) from google_calendar_start").query(Long.class).single()).isZero();
		/* and the session says so, for a screen whose read of the calendar failed */
		assertThat(as(THE_ASKER, get("/api/me")).getContentAsString()).contains("\"googleCalendarOffered\":false");
	}

	/** What is past its time is forgotten here too, and a calendar connected before the settings were lost is left as it is. */
	@Test
	void theClockForgetsAndWritesNothing() {
		db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, 'all', 'v1.x')")
				.param(idOf(ASKER)).update();
		db.sql("insert into google_calendar_start values (?, repeat('a', 64), repeat('b', 64), 'all', 'sr', ?::timestamptz),"
						+ " (?, repeat('c', 64), repeat('b', 64), 'all', 'sr', ?::timestamptz)")
				.params(idOf(ASKER), "2026-09-14T22:30:00Z", idOf(SOMEBODY_ELSE), "2026-09-14T22:30:01Z").update();
		db.sql("insert into google_calendar_leaving (member, sealed_grant, left_at) values"
				+ " (1, 'v1.x', '2026-09-11T22:30:00Z'), (2, 'v1.x', '2026-09-11T22:30:01Z')").update();

		kept.pass();

		assertThat(db.sql("select competitor_id from google_calendar_start").query(Long.class).list())
				.containsExactly(idOf(SOMEBODY_ELSE));
		assertThat(db.sql("select member from google_calendar_leaving").query(Long.class).list()).containsExactly(2L);
		assertThat(db.sql("select state from google_calendar").query(String.class).list()).containsExactly("connecting");
	}
}
