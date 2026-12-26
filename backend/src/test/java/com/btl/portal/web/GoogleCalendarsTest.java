package com.btl.portal.web;

import com.btl.portal.web.AGoogleOfItsOwn.Reply;
import com.btl.portal.web.GoogleCalendars.Answer;
import com.btl.portal.web.GoogleCalendars.How;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ExtendWith(OutputCaptureExtension.class)
class GoogleCalendarsTest {

	static final String A_KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

	private static final GoogleSettings SETTINGS = new GoogleSettings("the-client", "the-secret-of-the-client", A_KEY);

	private final AGoogleOfItsOwn itself = new AGoogleOfItsOwn();

	private final GoogleCalendars google = speakingTo(itself.address(), 5000);

	private static GoogleCalendars speakingTo(String address, long waitMillis) {
		return new GoogleCalendars(SETTINGS, "https://portal.example", address, address, waitMillis, new ObjectMapper());
	}

	@AfterEach
	void close() {
		itself.close();
	}

	@Test
	void heIsAskedByGoogleForThatCalendarAloneAndForAPermissionThatLasts() {
		URI page = URI.create(google.whereHeIsAsked("the-state", "the-verifier"));

		assertThat(page.toString()).startsWith("https://accounts.google.com/o/oauth2/v2/auth?")
				.doesNotContain("the-verifier").doesNotContain("the-secret-of-the-client");
		assertThat(AGoogleOfItsOwn.fieldsOf(page.getRawQuery())).isEqualTo(Map.of(
				"client_id", "the-client",
				"redirect_uri", "https://portal.example/api/google-calendar/return",
				"response_type", "code",
				"scope", "https://www.googleapis.com/auth/calendar.app.created",
				"access_type", "offline",
				"prompt", "consent select_account",
				"state", "the-state",
				"code_challenge", GoogleCalendars.challengeOf("the-verifier"),
				"code_challenge_method", "S256"));
	}

	/** The example of RFC 7636, appendix B. */
	@Test
	void theChallengeIsTheOneOfTheStandard() {
		assertThat(GoogleCalendars.challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
				.isEqualTo("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
	}

	@Test
	void aCodeIsExchangedWithEverythingGoogleAsksFor() {
		google.permissionFor("a code/1", "the-verifier");

		assertThat(itself.asked).singleElement().satisfies(one -> {
			assertThat(one.line()).isEqualTo("POST /token");
			assertThat(one.form()).isEqualTo(Map.of("grant_type", "authorization_code", "code", "a code/1",
					"code_verifier", "the-verifier", "redirect_uri", "https://portal.example/api/google-calendar/return",
					"client_id", "the-client", "client_secret", "the-secret-of-the-client"));
		});
	}

	@ParameterizedTest
	@CsvSource({"200, DONE", "204, DONE", "400, NOT_TAKEN", "401, LATER", "403, LATER", "404, GONE", "409, THERE_ALREADY",
			"410, GONE", "429, LATER", "500, LATER", "503, LATER"})
	void eachAnswerOfTheCalendarIsWhatGoogleSaysItIs(int status, How how) {
		itself.instead = one -> status < 300 ? new Reply(status, "") : Reply.refusing(status, "rateLimitExceeded");

		assertThat(google.calendar("access", "id").how()).isEqualTo(how);
	}

	@ParameterizedTest
	@CsvSource({"invalid_grant, TAKEN_BACK", "invalid_request, NOT_TAKEN"})
	void onlyAPermissionTakenBackIsTheEndOfOne(String error, How how) {
		itself.instead = one -> new Reply(400, "{\"error\":\"" + error + "\"}");

		assertThat(google.anHourOf("a-permission").how()).isEqualTo(how);
	}

	@Test
	void theLogSaysWhatWasAskedAndTheReasonAndNothingThatWasSent(CapturedOutput printed) {
		itself.instead = one -> Reply.refusing(403, "quota\\nExceeded");
		google.add("the-access", "the-calendar@group", Map.of("summary", "the-title"));
		itself.instead = one -> new Reply(401, "{\"error\":\"invalid_client\",\"error_description\":\"no the-secret\"}");
		google.anHourOf("the-permission");
		itself.instead = one -> new Reply(500, "<html>the-page</html>");
		google.giveBack("the-permission");

		assertThat(printed.getAll()).contains("Google did not add an entry: 403 quotaExceeded")
				.contains("Google did not renew the access: 401 invalid_client")
				.contains("Google did not give a permission back: 500")
				.doesNotContain("the-access").doesNotContain("the-calendar@group").doesNotContain("the-title")
				.doesNotContain("the-permission").doesNotContain("the-secret").doesNotContain("the-page")
				.doesNotContain("a sentence");
	}

	/** What Google gives is what opens a member's calendar, so an answer that is printed by mistake does not say it. */
	@Test
	void anAnswerThatIsPrintedSaysNothingOfWhatIsInIt() {
		itself.instead = one -> new Reply(200, "{\"refresh_token\":\"the-permission\",\"access_token\":\"the-access\"}");

		Answer given = google.permissionFor("a-code", "the-verifier");

		assertThat(given.said("refresh_token")).isEqualTo("the-permission");
		assertThat(given).hasToString("Answer[how=DONE]");
	}

	@Test
	void whoeverDoesNotAnswerInTimeLeavesItUnknownAndWhoeverIsNotThereWasNotAsked(CapturedOutput printed) {
		itself.meanwhile = one -> {
			try {
				Thread.sleep(3000);
			}
			catch (InterruptedException over) {
				Thread.currentThread().interrupt();
			}
		};

		Answer late = speakingTo(itself.address(), 300).makeACalendar("access", "BTL kalendar", "Europe/Belgrade");

		assertThat(late.how()).isEqualTo(How.NOBODY_KNOWS);
		assertThat(late.said("id")).isEmpty();

		AGoogleOfItsOwn closed = new AGoogleOfItsOwn();
		closed.close();

		assertThat(speakingTo(closed.address(), 5000).anHourOf("a-permission").how()).isEqualTo(How.LATER);
		assertThat(printed.getAll()).contains("Google was not reached to make the calendar: TimeoutException")
				.contains("Google was not reached to renew the access: ConnectException").doesNotContain("a-permission");
	}

	@Test
	void anAnswerLongerThanItMayBeIsNotRead() {
		itself.instead = one -> new Reply(200, " ".repeat(1_000_001));

		assertThat(google.calendar("access", "id").how()).isEqualTo(How.NOBODY_KNOWS);
	}

	/** Where Google would send it on to is not asked: what is sent carries a permission. */
	@Test
	void nobodyIsFollowedElsewhere() {
		itself.instead = one -> new Reply(302, "");

		assertThat(google.anHourOf("a-permission").how()).isEqualTo(How.LATER);
		assertThat(itself.lines()).containsExactly("POST /token");
	}

	@ParameterizedTest
	@ValueSource(strings = {"https://example.com", "http://www.googleapis.com", "https://www.googleapis.com.example.com",
			"https://www.googleapis.com@example.com"})
	void itSpeaksToNobodyButGoogle(String address) {
		assertThatThrownBy(() -> speakingTo(address, 5000)).isInstanceOf(IllegalArgumentException.class)
				.hasMessage("The calendar on a Google account speaks to Google and to nobody else");
		assertThatThrownBy(() -> new GoogleCalendars(SETTINGS, "https://portal.example", "https://oauth2.googleapis.com",
				address, 5000, new ObjectMapper())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void theSettingsAreAllOrNoneAndHalfOfThemIsSaidOnceWithoutAValue(CapturedOutput printed) {
		assertThat(SETTINGS.areSet()).isTrue();
		assertThat(new GoogleSettings("", " ", "").areSet()).isFalse();
		assertThat(printed.getAll()).doesNotContain("is off");

		assertThat(new GoogleSettings("", "the-secret", A_KEY).areSet()).isFalse();
		assertThat(new GoogleSettings("the-client", "", A_KEY).areSet()).isFalse();
		assertThat(new GoogleSettings("the-client", "the-secret", "too-short").areSet()).isFalse();
		assertThat(printed.getAll().split("The calendar on a Google account is off", -1)).hasSize(4);
		assertThat(printed.getAll()).doesNotContain("the-client").doesNotContain("the-secret").doesNotContain("too-short")
				.doesNotContain(A_KEY);
	}
}
