package com.btl.portal.web;

import com.btl.portal.domain.token.SecretToken;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.ConnectException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * GOOGLE, AS THE PORTAL SPEAKS TO IT: the permission of a member, and the one calendar made with it.
 *
 * <p>The shape of {@link Translator} and {@link FacebookGraph}, and for their reasons: a term the whole answer has to come
 * in, an answer of at most so many bytes, no address followed that Google redirects to, and <b>nothing in the log but what
 * was asked for, the number of the answer and Google's own one-word reason</b>. No permission, no secret, no address with an
 * id in it, and none of Google's sentences, which may quote what they were sent.
 *
 * <p><b>IT SPEAKS TO GOOGLE'S TWO HOSTS AND TO NO OTHER</b>, refused while the server is coming up. A case hands in a server
 * of its own on this machine, which is the one exception.
 *
 * <p>It never fails and never waits past its term: what came of a request is one of {@link How}, and what is to be done about
 * it is {@link GoogleCalendarsAreKept}'s.
 */
@Component
class GoogleCalendars {

	/** The calendars this portal made on his account, and nothing else he has (the owner's „Kreni", 26.12.2026). */
	static final String ONLY_WHAT_IT_MADE = "https://www.googleapis.com/auth/calendar.app.created";

	private static final Logger LOG = LoggerFactory.getLogger(GoogleCalendars.class);

	private static final String WHERE_HE_IS_ASKED = "https://accounts.google.com/o/oauth2/v2/auth";

	private static final Set<String> GOOGLES = Set.of("https://oauth2.googleapis.com", "https://www.googleapis.com");

	private static final String THIS_MACHINE = "127.0.0.1";

	/** More than an entry with a description of every race of an event comes back as, and less than a flood. */
	private static final long AN_ANSWER_AT_MOST = 1_000_000;

	private final GoogleSettings settings;

	private final String permissions;

	private final String calendars;

	private final String comesBackTo;

	private final Duration term;

	private final HttpClient client;

	private final ObjectMapper json;

	/**
	 * @param permissions where a permission is given, renewed and given back
	 * @param api         where the calendars are
	 * @param waitMillis  how long one request may take, from sending it to the last byte of the answer
	 */
	GoogleCalendars(GoogleSettings settings, @Value("${btl.portal.address}") String portal,
			@Value("${btl.google.permissions-at:https://oauth2.googleapis.com}") String permissions,
			@Value("${btl.google.calendars-at:https://www.googleapis.com}") String api,
			@Value("${btl.google.wait-millis:15000}") long waitMillis, ObjectMapper json) {
		this.settings = settings;
		this.permissions = onlyGoogles(permissions);
		this.calendars = onlyGoogles(api) + "/calendar/v3/calendars";
		this.comesBackTo = portal + GoogleCalendarApi.HE_COMES_BACK_TO;
		this.term = Duration.ofMillis(waitMillis);
		this.client = HttpClient.newBuilder().connectTimeout(term).followRedirects(HttpClient.Redirect.NEVER).build();
		this.json = json;
	}

	private static String onlyGoogles(String address) {
		if (!GOOGLES.contains(address) && !THIS_MACHINE.equals(URI.create(address).getHost())) {
			throw new IllegalArgumentException("The calendar on a Google account speaks to Google and to nobody else");
		}

		return address;
	}

	/** What came of a request. */
	enum How {
		DONE,
		/** There is no such calendar or entry, or no longer. */
		GONE,
		/** An entry of that name is there already. */
		THERE_ALREADY,
		/** The permission is no longer one: he took it back, it ran out, or it was given to another application. */
		TAKEN_BACK,
		/** Google does not take what it was sent, and would not take it again. */
		NOT_TAKEN,
		/** Not now: too many requests, or something wrong at Google's end or ours. Nothing was done. */
		LATER,
		/** No answer came, so nobody can say whether it was done. */
		NOBODY_KNOWS
	}

	record Answer(How how, JsonNode body) {

		boolean is(How one) {
			return how == one;
		}

		/** A field of what Google answered, or an empty text where it is not there. */
		String said(String field) {
			return body.path(field).asString("");
		}

		/** Never what Google answered, whatever is printed: a permission and an hour of access are in it. */
		@Override
		public String toString() {
			return "Answer[how=" + how + "]";
		}
	}

	/**
	 * The page of Google he is sent to. {@code offline} and {@code consent}, because only together do they bring a
	 * permission that lasts, every time; {@code select_account}, because the account he is signed in to need not be the one
	 * on his telephone.
	 */
	String whereHeIsAsked(String state, String verifier) {
		return WHERE_HE_IS_ASKED + "?" + form(Map.of(
				"client_id", settings.clientId(),
				"redirect_uri", comesBackTo,
				"response_type", "code",
				"scope", ONLY_WHAT_IT_MADE,
				"access_type", "offline",
				"prompt", "consent select_account",
				"state", state,
				"code_challenge", challengeOf(verifier),
				"code_challenge_method", "S256"));
	}

	/** RFC 7636, 4.2: the SHA-256 of the verifier, in base64url. */
	static String challengeOf(String verifier) {
		return Base64.getUrlEncoder().withoutPadding()
				.encodeToString(HexFormat.of().parseHex(SecretToken.hashOf(verifier)));
	}

	/** What the code he came back with is worth: {@code refresh_token}, {@code access_token} and {@code scope}. */
	Answer permissionFor(String code, String verifier) {
		return posted("exchange a code", "/token", Map.of("grant_type", "authorization_code", "code", code,
				"code_verifier", verifier, "redirect_uri", comesBackTo, "client_id", settings.clientId(),
				"client_secret", settings.clientSecret()));
	}

	/** An hour of access, in {@code access_token}, out of the permission that lasts. */
	Answer anHourOf(String grant) {
		return posted("renew the access", "/token", Map.of("grant_type", "refresh_token", "refresh_token", grant,
				"client_id", settings.clientId(), "client_secret", settings.clientSecret()));
	}

	/** Gives the permission back. {@link How#NOT_TAKEN} is a permission that was no longer one. */
	Answer giveBack(String token) {
		return posted("give a permission back", "/revoke", Map.of("token", token));
	}

	Answer makeACalendar(String access, String name, String zone) {
		return asked("make the calendar", access, "POST", "", Map.of("summary", name, "timeZone", zone));
	}

	Answer calendar(String access, String calendar) {
		return asked("look at the calendar", access, "GET", "/" + part(calendar), null);
	}

	Answer deleteTheCalendar(String access, String calendar) {
		return asked("delete the calendar", access, "DELETE", "/" + part(calendar), null);
	}

	/**
	 * As {@link #calendar}, for one that is expected not to be there: {@link How#GONE} is then an answer and no trouble, so it
	 * is not put in the log.
	 */
	Answer isThereACalendar(String access, String calendar) {
		return askedWhetherThere("look at the calendar", access, "GET", "/" + part(calendar));
	}

	/** As {@link #deleteTheCalendar}, on the same terms as {@link #isThereACalendar}. */
	Answer deleteTheCalendarIfThere(String access, String calendar) {
		return askedWhetherThere("delete the calendar", access, "DELETE", "/" + part(calendar));
	}

	Answer add(String access, String calendar, Map<String, Object> entry) {
		return asked("add an entry", access, "POST", "/" + part(calendar) + "/events", entry);
	}

	Answer change(String access, String calendar, String id, Map<String, Object> entry) {
		return asked("change an entry", access, "PUT", "/" + part(calendar) + "/events/" + part(id), entry);
	}

	Answer remove(String access, String calendar, String id) {
		return asked("remove an entry", access, "DELETE", "/" + part(calendar) + "/events/" + part(id), null);
	}

	private Answer posted(String what, String path, Map<String, String> fields) {
		return sent(what, HttpRequest.newBuilder(URI.create(permissions + path))
				.header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_FORM_URLENCODED_VALUE)
				.POST(BodyPublishers.ofString(form(fields))).build(), false);
	}

	private Answer asked(String what, String access, String verb, String path, Map<String, ?> body) {
		return sent(what, toTheCalendars(access, verb, path, body), false);
	}

	private Answer askedWhetherThere(String what, String access, String verb, String path) {
		return sent(what, toTheCalendars(access, verb, path, null), true);
	}

	private HttpRequest toTheCalendars(String access, String verb, String path, Map<String, ?> body) {
		BodyPublisher sending = body == null ? BodyPublishers.noBody()
				: BodyPublishers.ofString(json.writeValueAsString(body), StandardCharsets.UTF_8);

		return HttpRequest.newBuilder(URI.create(calendars + path))
				.header(HttpHeaders.AUTHORIZATION, "Bearer " + access)
				.header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
				.method(verb, sending).build();
	}

	/** The term is kept here and not by {@code HttpRequest.timeout}, for {@link Translator}'s reason. */
	private Answer sent(String what, HttpRequest request, boolean mayBeGone) {
		CompletableFuture<HttpResponse<String>> exchange = client.sendAsync(request,
				about -> AnAnswerOfAtMost.asText(AN_ANSWER_AT_MOST));

		try {
			HttpResponse<String> answer = exchange.copy().orTimeout(term.toMillis(), TimeUnit.MILLISECONDS).join();
			JsonNode body = treeOf(answer.body());
			How how = howOf(answer.statusCode(), body);

			if (how != How.DONE && !(mayBeGone && how == How.GONE)) {
				LOG.warn("Google did not {}: {} {}", what, answer.statusCode(), reasonIn(body));
			}

			return new Answer(how, body);
		}
		catch (CompletionException failed) {
			exchange.cancel(true);
			LOG.warn("Google was not reached to {}: {}", what, failed.getCause().getClass().getSimpleName());

			return new Answer(failed.getCause() instanceof ConnectException ? How.LATER : How.NOBODY_KNOWS,
					json.createObjectNode());
		}
	}

	/** Google's „Handle API errors" and RFC 6749, 5.2. */
	private static How howOf(int status, JsonNode body) {
		return switch (status) {
			case 200, 204 -> How.DONE;
			case 404, 410 -> How.GONE;
			case 409 -> How.THERE_ALREADY;
			case 400 -> body.path("error").asString("").equals("invalid_grant") ? How.TAKEN_BACK : How.NOT_TAKEN;
			default -> How.LATER;
		};
	}

	/** The one word Google gives for it: a text beside a permission, and the first of a list beside a calendar. */
	private static String reasonIn(JsonNode body) {
		JsonNode error = body.path("error");

		return error.asString(error.path("errors").path(0).path("reason").asString("")).replaceAll("[^A-Za-z_]", "");
	}

	private JsonNode treeOf(String answer) {
		try {
			return json.readTree(answer);
		}
		catch (RuntimeException notJson) {
			return json.createObjectNode();
		}
	}

	private static String form(Map<String, String> fields) {
		return fields.entrySet().stream().map(one -> one.getKey() + "=" + part(one.getValue()))
				.collect(Collectors.joining("&"));
	}

	private static String part(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
	}
}
