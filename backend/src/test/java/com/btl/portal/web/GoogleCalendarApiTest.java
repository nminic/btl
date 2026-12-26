package com.btl.portal.web;

import com.btl.portal.web.AGoogleOfItsOwn.Code;
import com.btl.portal.web.AGoogleOfItsOwn.Reply;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class GoogleCalendarApiTest extends AGoogleCalendarOfACase {

	private static final String ALL_IN_SERBIAN = "{\"what\":\"all\",\"language\":\"sr\"}";

	private static MockHttpServletRequestBuilder writing(String body) {
		return put("/api/me/google-calendar").contentType(MediaType.APPLICATION_JSON).content(body);
	}

	private static List<MockHttpServletRequestBuilder> everyRoute() {
		return List.of(get("/api/me/google-calendar"), starting(ALL_IN_SERBIAN), writing("{\"what\":\"mine\"}"),
				delete("/api/me/google-calendar"));
	}

	private String his() throws Exception {
		MockHttpServletResponse answered = as(THE_ASKER, get("/api/me/google-calendar"));

		assertThat(answered.getStatus()).isEqualTo(200);

		return answered.getContentAsString();
	}

	private long rows(String table) {
		return db.sql("select count(*) from " + table).query(Long.class).single();
	}

	@Test
	void whoeverIsNotSignedInIsToldToSignIn() throws Exception {
		for (MockHttpServletRequestBuilder one : everyRoute()) {
			assertThat(http.perform(one.with(csrf())).andReturn().getResponse().getStatus()).isEqualTo(401);
		}
	}

	/** ADL A8: the answer of an address that is not there, and nothing is started, changed or taken off. */
	@ParameterizedTest
	@ValueSource(strings = {THE_LAPSED, NEVER_PAID, A_GUEST, A_MODERATOR})
	void whoeverIsNoMemberWhoseFeeStandsIsToldNothingIsThere(String email) throws Exception {
		stands(LAPSED, "all", "a-permission", "istekli@group");

		for (MockHttpServletRequestBuilder one : everyRoute()) {
			MockHttpServletResponse answered = as(email, one);

			assertThat(answered.getStatus()).isEqualTo(404);
			assertThat(answered.getContentAsString()).isEmpty();
		}

		assertThat(rows("google_calendar_start")).isZero();
		assertThat(column("contents", LAPSED)).isEqualTo("all");
	}

	@Test
	void whoeverHasNoneIsToldItCanBeMade() throws Exception {
		assertThat(as(THE_ASKER, get("/api/me")).getContentAsString()).contains("\"googleCalendarOffered\":true");
		assertThat(his()).isEqualTo("{\"available\":true,\"state\":\"none\",\"what\":\"all\",\"lastWritten\":null}");
	}

	@Test
	void whoeverHasOneIsToldOfHisOwn() throws Exception {
		stands(ASKER, "all", HIS_PERMISSION, "njegov@group");
		db.sql("update google_calendar set state = 'broken', last_written_at = '2026-09-13T10:00:00Z'"
				+ " where competitor_id = ?").param(idOf(ASKER)).update();

		assertThat(his()).isEqualTo(
				"{\"available\":true,\"state\":\"broken\",\"what\":\"all\",\"lastWritten\":\"2026-09-13T10:00:00Z\"}");
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"{\"what\":\"some\",\"language\":\"sr\"} | \"what\"",
			"{\"language\":\"en\"} | \"what\"",
			"{\"what\":\"all\",\"language\":\"de\"} | \"language\"",
			"{\"what\":\"mine\"} | \"language\"",
			"{} | \"what\",\"language\"",
			"not json | \"what\",\"language\""})
	void aStartThatDoesNotSayBothIsNotComplete(String body, String missing) throws Exception {
		MockHttpServletResponse answered = as(THE_ASKER, starting(body));

		assertThat(answered.getStatus()).isEqualTo(400);
		assertThat(answered.getContentAsString())
				.isEqualTo("{\"reason\":\"theFormIsNotComplete\",\"missing\":[" + missing + "]}");
		assertThat(rows("google_calendar_start")).isZero();
	}

	@Test
	void whatStartsHimIsKeptAsHashesAndHisBrowserKeepsTheOtherHalf() throws Exception {
		MockHttpServletResponse answered = as(THE_ASKER, starting(ALL_IN_SERBIAN));
		Started started = startedIn(answered);

		assertThat(answered.getHeaders("Set-Cookie")).filteredOn(one -> one.startsWith("__Secure-btl-google="))
				.singleElement().asString().contains("Path=/api/google-calendar/return").contains("Max-Age=600")
				.contains("Secure").contains("HttpOnly").contains("SameSite=Lax");
		assertThat(GoogleCalendars.challengeOf(started.browser().getValue())).isEqualTo(started.challenge());
		assertThat(db.sql("select competitor_id || ' ' || contents || ' ' || language || ' ' || to_char(expires_at at time zone 'UTC',"
						+ " 'YYYY-MM-DD HH24:MI:SS')"
						+ " from google_calendar_start").query(String.class).single())
				.isEqualTo(idOf(ASKER) + " all sr 2026-09-14 22:40:00");
		assertThat(db.sql("select state_sha256 || browser_sha256 from google_calendar_start").query(String.class).single())
				.doesNotContain(started.state()).doesNotContain(started.browser().getValue());
	}

	/** Two members at once, and he comes back second with an account of his own: each permission goes to who gave it. */
	@Test
	void whoeverStartedIsWhoHasIt() throws Exception {
		db.sql("delete from google_calendar").update();
		Started others = starts(THE_OTHER, "all", "sr");
		Started his = starts(THE_ASKER, "mine", "en");
		saysYes(others, "tudji", "code-of-the-other");
		saysYes(his, HIS_ACCOUNT, "his-code");

		assertThat(comesBack("state=" + his.state() + "&code=his-code", his.browser()))
				.isEqualTo("/en/podesavanja?google=on");

		assertThat(his()).isEqualTo("{\"available\":true,\"state\":\"connecting\",\"what\":\"mine\",\"lastWritten\":null}");
		assertThat(rows("google_calendar")).isOne();
		assertThat(column("sealed_grant", ASKER)).doesNotContain(HIS_PERMISSION);
		assertThat(settings.key().open(column("sealed_grant", ASKER), idOf(ASKER))).contains(HIS_PERMISSION);

		assertThat(comesBack("state=" + others.state() + "&code=code-of-the-other", others.browser()))
				.isEqualTo("/sr/podesavanja?google=on");
		assertThat(settings.key().open(column("sealed_grant", SOMEBODY_ELSE), idOf(SOMEBODY_ELSE)))
				.contains(OTHERS_PERMISSION);
	}

	/** Whoever starts, and sends his own page of Google to somebody else, does not have that person's account. */
	@Test
	void anotherBrowserIsTurnedAwayAndTheStartIsSpent() throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		Started others = startedInAnotherBrowser();
		saysYes(his, "somebody", "a-code");

		assertThat(comesBack("state=" + his.state() + "&code=a-code", others.browser()))
				.isEqualTo("/en/podesavanja?google=failed");
		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.as("there is no second attempt").isEqualTo("/sr/podesavanja?google=failed");
		assertThat(GOOGLE.asked).isEmpty();
		assertThat(rows("google_calendar")).isOne();
	}

	private Started startedInAnotherBrowser() throws Exception {
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(SOMEBODY_ELSE)).update();
		Started others = starts(THE_OTHER, "mine", "sr");
		stands(SOMEBODY_ELSE, "mine", OTHERS_PERMISSION, OTHERS_CALENDAR);

		return others;
	}

	@Test
	void aBrowserWithNothingIsTurnedAway() throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		saysYes(his, HIS_ACCOUNT, "a-code");

		assertThat(comesBack("state=" + his.state() + "&code=a-code", null)).isEqualTo("/en/podesavanja?google=failed");
		assertThat(GOOGLE.asked).isEmpty();
	}

	@Test
	void aStateIsGoodOnce() throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		saysYes(his, HIS_ACCOUNT, "a-code");
		comesBack("state=" + his.state() + "&code=a-code", his.browser());
		int asked = GOOGLE.asked.size();

		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.isEqualTo("/sr/podesavanja?google=failed");
		assertThat(GOOGLE.asked).hasSize(asked);
	}

	@Test
	void aSecondStartTakesThePlaceOfTheFirst() throws Exception {
		Started first = starts(THE_ASKER, "all", "en");
		Started second = starts(THE_ASKER, "mine", "sr");
		saysYes(second, HIS_ACCOUNT, "a-code");

		assertThat(comesBack("state=" + first.state() + "&code=a-code", first.browser()))
				.isEqualTo("/sr/podesavanja?google=failed");
		assertThat(comesBack("state=" + second.state() + "&code=a-code", second.browser()))
				.isEqualTo("/sr/podesavanja?google=on");
		assertThat(column("contents", ASKER)).isEqualTo("mine");
	}

	@ParameterizedTest
	@ValueSource(strings = {"update google_calendar_start set expires_at = '2026-09-14T22:30:00Z'",
			"delete from membership"})
	void whoeverComesBackTooLateOrWithoutAFeeHasNone(String meanwhile) throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		saysYes(his, HIS_ACCOUNT, "a-code");
		db.sql(meanwhile).update();

		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.isEqualTo("/en/podesavanja?google=failed");
		assertThat(GOOGLE.asked).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({"access_denied, refused", "server_error, failed"})
	void whoeverSaysNoIsToldSoAndHasNone(String error, String came) throws Exception {
		Started his = starts(THE_ASKER, "all", "en");

		assertThat(comesBack("error=" + error + "&state=" + his.state(), his.browser()))
				.isEqualTo("/en/podesavanja?google=" + came);
		assertThat(his()).contains("\"state\":\"none\"");
		assertThat(GOOGLE.asked).isEmpty();
	}

	@Test
	void whoeverPermitsLessHasRefusedAndItIsGivenBack() throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		GOOGLE.codes.put("a-code", new Code(HIS_ACCOUNT, his.challenge(), "openid"));

		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.isEqualTo("/en/podesavanja?google=refused");
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(his()).contains("\"state\":\"none\"");
	}

	@Test
	void aCodeGoogleDoesNotTakeAndAnAnswerWithNoPermissionAreFailures() throws Exception {
		Started his = starts(THE_ASKER, "all", "en");
		assertThat(comesBack("state=" + his.state() + "&code=invented", his.browser()))
				.isEqualTo("/en/podesavanja?google=failed");

		GOOGLE.instead = one -> new Reply(200, "{\"access_token\":\"an-hour\"}");
		Started again = starts(THE_ASKER, "all", "en");
		assertThat(comesBack("state=" + again.state() + "&code=a-code", again.browser()))
				.isEqualTo("/en/podesavanja?google=failed");
		assertThat(his()).contains("\"state\":\"none\"");
	}

	@Test
	void whatIsAnsweredOnTheWayBackIsKeptByNobodyAndTheCookieIsOver() throws Exception {
		MockHttpServletResponse answered = http.perform(get(GoogleCalendarApi.HE_COMES_BACK_TO)
				.param("state", "x").param("code", "y").cookie(new Cookie(GoogleCalendarApi.THE_BROWSER_THAT_STARTED, "z")))
				.andReturn().getResponse();

		assertThat(answered.getHeader("Location")).isEqualTo("/sr/podesavanja?google=failed");
		assertThat(answered.getHeader("Cache-Control")).isEqualTo("no-store");
		assertThat(answered.getHeader("Referrer-Policy")).isEqualTo("no-referrer");
		assertThat(answered.getHeaders("Set-Cookie")).filteredOn(one -> one.startsWith("__Secure-btl-google="))
				.singleElement().asString().startsWith("__Secure-btl-google=; Path=/api/google-calendar/return; Max-Age=0");
	}

	/** A HEAD would spend it, so it is not opened; and nothing at all about it is a page of its own. */
	@Test
	void theWayBackIsOpenForReadingAlone() throws Exception {
		assertThat(http.perform(head(GoogleCalendarApi.HE_COMES_BACK_TO)).andReturn().getResponse().getStatus())
				.isEqualTo(401);
		assertThat(comesBack("", null)).isEqualTo("/sr/podesavanja?google=failed");
	}

	@Test
	void whoeverHasOneThatStandsDoesNotStartAnother() throws Exception {
		stands(ASKER, "all", HIS_PERMISSION, "njegov@group");

		assertThat(as(THE_ASKER, starting(ALL_IN_SERBIAN)).getStatus()).isEqualTo(409);
		assertThat(rows("google_calendar_start")).isZero();
	}

	/** Two windows: the calendar was connected in one while the other was at Google. */
	@Test
	void aCalendarThatStandsIsNotTouchedByASecondReturn() throws Exception {
		Started his = starts(THE_ASKER, "mine", "en");
		saysYes(his, "another-account", "a-code");
		stands(ASKER, "all", HIS_PERMISSION, "njegov@group");

		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.isEqualTo("/en/podesavanja?google=failed");
		assertThat(column("contents || state", ASKER)).isEqualTo("allon");
		assertThat(settings.key().open(column("sealed_grant", ASKER), idOf(ASKER))).contains(HIS_PERMISSION);

		assertThat(leftBehind()).as("what he has just permitted is used by nobody, and Google is told so")
				.containsExactly("permission-of-another-account null");

		GOOGLE.permissions.put(HIS_PERMISSION, HIS_ACCOUNT);
		GOOGLE.on.put("njegov@group", HIS_ACCOUNT);
		kept.tellGoogleWhoLeft();

		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION, HIS_PERMISSION);
	}

	/** The permissions Google is to be told are over, opened, and the calendar of each. */
	private List<String> leftBehind() {
		return db.sql("select sealed_grant, calendar_id from google_calendar_leaving where member = ? order by id")
				.param(idOf(ASKER)).query((row, one) -> settings.key().open(row.getString(1), idOf(ASKER)).orElseThrow() + " "
						+ row.getString(2)).list();
	}

	@Test
	void aBrokenOneIsConnectedAgainAndKeepsWhereItWas() throws Exception {
		stands(ASKER, "all", "old", "njegov@group");
		db.sql("update google_calendar set state = 'broken', failures = 25, retry_at = '2030-01-01' where competitor_id = ?")
				.param(idOf(ASKER)).update();
		Started his = starts(THE_ASKER, "mine", "sr");
		saysYes(his, HIS_ACCOUNT, "a-code");

		assertThat(comesBack("state=" + his.state() + "&code=a-code", his.browser()))
				.isEqualTo("/sr/podesavanja?google=on");
		assertThat(column("concat_ws(' ', state, contents, calendar_id, failures, retry_at, checked_at)", ASKER))
				.isEqualTo("connecting mine njegov@group 0");
		assertThat(settings.key().open(column("sealed_grant", ASKER), idOf(ASKER))).contains(HIS_PERMISSION);
		assertThat(leftBehind()).as("the permission it had, and where it was").containsExactly("old njegov@group");
	}

	@Test
	void whatGoesInIsChangedInHisAlone() throws Exception {
		stands(ASKER, "mine", HIS_PERMISSION, "njegov@group");

		MockHttpServletResponse answered = as(THE_ASKER, writing("{\"what\":\"all\"}"));

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(answered.getContentAsString())
				.isEqualTo("{\"available\":true,\"state\":\"on\",\"what\":\"all\",\"lastWritten\":null}");
		assertThat(column("contents", SOMEBODY_ELSE)).isEqualTo("mine");
	}

	@ParameterizedTest
	@ValueSource(strings = {"{\"what\":\"whole\"}", "{}", "not json"})
	void aChoiceThatIsNoneIsNotComplete(String body) throws Exception {
		stands(ASKER, "mine", HIS_PERMISSION, "njegov@group");

		MockHttpServletResponse answered = as(THE_ASKER, writing(body));

		assertThat(answered.getStatus()).isEqualTo(400);
		assertThat(answered.getContentAsString()).isEqualTo("{\"reason\":\"theFormIsNotComplete\",\"missing\":[\"what\"]}");
		assertThat(column("contents", ASKER)).isEqualTo("mine");
	}

	@Test
	void whoeverHasNoneHasNothingToChoose() throws Exception {
		assertThat(as(THE_ASKER, writing("{\"what\":\"all\"}")).getStatus()).isEqualTo(404);
	}

	@Test
	void takenOffItIsGoneHereAtOnceAndGoogleIsStillToHear() throws Exception {
		db.sql("insert into google_calendar_start values (?, repeat('a', 64), repeat('b', 64), 'all', 'sr', now())")
				.param(idOf(ASKER)).update();
		stands(ASKER, "mine", HIS_PERMISSION, "njegov@group");

		assertThat(as(THE_ASKER, delete("/api/me/google-calendar")).getStatus()).isEqualTo(204);

		assertThat(his()).contains("\"state\":\"none\"");
		assertThat(rows("google_calendar_start")).isZero();
		assertThat(db.sql("select member || ' ' || calendar_id from google_calendar_leaving").query(String.class).list())
				.containsExactly(idOf(ASKER) + " njegov@group");
		assertThat(column("state", SOMEBODY_ELSE)).isEqualTo("on");
		assertThat(as(THE_ASKER, delete("/api/me/google-calendar")).getStatus()).as("twice is once").isEqualTo(204);
	}
}
