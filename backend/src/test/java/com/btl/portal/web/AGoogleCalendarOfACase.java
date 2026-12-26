package com.btl.portal.web;

import com.btl.portal.web.AGoogleOfItsOwn.Code;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.net.URI;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE MEMBERS OF {@link ACalendarOfACase}, on a server that has the settings of Google and speaks to a Google of its own.
 *
 * <p>{@link #THE_OTHER} always has a calendar on Google of his own, on another account and under another permission, and he
 * comes before the asker in every order there is, so „any calendar" and „any permission" each write where it shows.
 *
 * <p>These cases run in a transaction that is never committed, so the runs the routes start on threads of their own find no
 * calendar and do nothing; a case that measures writing calls the run itself. {@code ACalendarIsWrittenOffTheRequestTest}
 * measures the routes with the runs behind them.
 */
abstract class AGoogleCalendarOfACase extends ACalendarOfACase {

	static final AGoogleOfItsOwn GOOGLE = new AGoogleOfItsOwn();

	static final String HIS_ACCOUNT = "njegov";

	static final String HIS_PERMISSION = "permission-of-njegov";

	static final String OTHERS_PERMISSION = "permission-of-tudji";

	static final String OTHERS_CALENDAR = "tudji@group.calendar.google.com";

	@Autowired
	GoogleSettings settings;

	@Autowired
	GoogleCalendarsAreKept kept;

	@DynamicPropertySource
	static void theServerSpeaksToThisGoogle(DynamicPropertyRegistry registry) {
		AGoogleOfItsOwn.isSpokenTo(registry, GOOGLE::address);
	}

	@BeforeEach
	void anotherMemberHasACalendarOnHisGoogle() {
		GOOGLE.forget();
		GOOGLE.permissions.put(OTHERS_PERMISSION, "tudji");
		GOOGLE.on.put(OTHERS_CALENDAR, "tudji");
		GOOGLE.entries.put(OTHERS_CALENDAR, new ConcurrentHashMap<>());
		stands(SOMEBODY_ELSE, "mine", OTHERS_PERMISSION, OTHERS_CALENDAR);
	}

	/** A calendar that has been written once, and looked at just now. */
	void stands(String member, String contents, String permission, String calendar) {
		db.sql("insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, checked_at)"
						+ " values (?, ?, 'on', ?, ?, ?)")
				.params(idOf(member), contents, settings.key().seal(permission, idOf(member)), calendar,
						Timestamp.from(NOW)).update();
	}

	/** The permission is given and nothing has been written yet. */
	void connecting(String contents) {
		GOOGLE.permissions.put(HIS_PERMISSION, HIS_ACCOUNT);
		db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, ?, ?)")
				.params(idOf(ASKER), contents, settings.key().seal(HIS_PERMISSION, idOf(ASKER))).update();
	}

	/** One run over everybody, on this thread. */
	void run() {
		kept.everything();
	}

	/** His one calendar on Google. */
	String hisOnGoogle() {
		List<String> all = GOOGLE.calendarsOf(HIS_ACCOUNT);

		assertThat(all).hasSize(1);

		return all.get(0);
	}

	Map<String, Map<String, Object>> standingInHis() {
		return GOOGLE.standingIn(hisOnGoogle());
	}

	String column(String which, String member) {
		return db.sql("select (" + which + ")::text from google_calendar where competitor_id = ?").param(idOf(member))
				.query((row, one) -> String.valueOf(row.getString(1))).single();
	}

	/** Where the start sent him, and the cookie it left in his browser. */
	record Started(String state, String challenge, Cookie browser) {
	}

	static MockHttpServletRequestBuilder starting(String body) {
		return post("/api/me/google-calendar/start").contentType(MediaType.APPLICATION_JSON).content(body);
	}

	static Started startedIn(MockHttpServletResponse answered) throws Exception {
		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(200);
		Map<String, String> asked = AGoogleOfItsOwn.fieldsOf(URI.create(
				JsonPath.<String>read(answered.getContentAsString(), "$.address")).getRawQuery());

		return new Started(asked.get("state"), asked.get("code_challenge"),
				answered.getCookie(GoogleCalendarApi.THE_BROWSER_THAT_STARTED));
	}

	Started starts(String email, String what, String language) throws Exception {
		return startedIn(as(email, starting("{\"what\":\"" + what + "\",\"language\":\"" + language + "\"}")));
	}

	/** He says yes at Google, with this account, and Google gives this code. */
	void saysYes(Started started, String account, String code) {
		GOOGLE.codes.put(code, new Code(account, started.challenge(), GoogleCalendars.ONLY_WHAT_IT_MADE));
	}

	/** Where he is sent on to. The browser sends no session with it: that cookie is SameSite=Strict. */
	String comesBack(String query, Cookie browser) throws Exception {
		var asking = get(URI.create(GoogleCalendarApi.HE_COMES_BACK_TO + "?" + query));
		MockHttpServletResponse answered = http.perform(browser == null ? asking : asking.cookie(browser)).andReturn()
				.getResponse();

		assertThat(answered.getStatus()).isEqualTo(302);

		return answered.getHeader("Location");
	}
}
