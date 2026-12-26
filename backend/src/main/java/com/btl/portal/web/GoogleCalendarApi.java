package com.btl.portal.web;

import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.web.GoogleCalendars.Answer;
import com.btl.portal.web.GoogleCalendars.How;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * THE BTL CALENDAR ON A MEMBER'S OWN GOOGLE ACCOUNT: he permits it once, chooses what goes in, and may take it off.
 *
 * <p>Owner, 26.12.2026: „ALI JA NE ZELIM TRKU PO TRKU, JA ZELIM CEO KALENDAR KAO NOVI LAYER!”, and „Kreni” to a calendar the
 * portal makes on his account with a permission that reaches that calendar alone. What is written into it is
 * {@link GoogleCalendarsAreKept}'s, and no request here waits for that.
 *
 * <p><b>SO MANY TIMES AN HOUR FOR ONE MEMBER</b> ({@link AttemptsAtTheDoor#aCalendarOnGoogle}): every start and every change of
 * what goes in is some hundreds of requests to Google, which counts them for the whole portal together.
 *
 * <p><b>WHO MAY: A MEMBER WHOSE FEE STANDS</b>, as with the calendar in a phone ({@link MeCalendarApi}); everybody else who is
 * signed in is told the address is not there (ADL A8).
 *
 * <p><b>HOW HE IS KNOWN WHEN HE COMES BACK FROM GOOGLE.</b> The cookie of his session is {@code SameSite=Strict}, so his browser
 * does not send it with a page Google sends him to, and the address he comes back to is open. What says who he is are two
 * secrets that have to arrive together:
 *
 * <ul>
 * <li><b>{@code state}</b>, which went through Google. It is his row, it is spent by being asked for, and it is good for ten
 * minutes. A second use finds nothing.
 * <li><b>A cookie of its own</b>, {@code SameSite=Lax} and sent to that one address, which only the browser that started has.
 * Without it, whoever started could send his own link of Google to somebody else, and that person's account would be tied to
 * his membership; and the other way round. It is also the verifier of PKCE (RFC 7636), so a code read on the way is worth
 * nothing to whoever read it.
 * </ul>
 */
@RestController
class GoogleCalendarApi {

	/** Read by {@link ApiSecurity}, which opens it, and by {@link GoogleCalendars}, which tells it to Google. */
	static final String HE_COMES_BACK_TO = "/api/google-calendar/return";

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** {@code __Secure-} is the browser's own promise that it was set over https. */
	static final String THE_BROWSER_THAT_STARTED = "__Secure-btl-google";

	private static final Duration TO_COME_BACK = Duration.ofMinutes(10);

	private static final Set<String> CONTENTS = Set.of("all", "mine");

	private static final Set<String> LANGUAGES = Set.of("sr", "en");

	private final JdbcClient db;

	private final ActiveMemberOrAdministration readers;

	private final GoogleSettings settings;

	private final GoogleCalendars google;

	private final GoogleCalendarsAreKept kept;

	private final AttemptsAtTheDoor door;

	private final Clock clock;

	GoogleCalendarApi(JdbcClient db, ActiveMemberOrAdministration readers, GoogleSettings settings, GoogleCalendars google,
			GoogleCalendarsAreKept kept, AttemptsAtTheDoor door, Clock clock) {
		this.db = db;
		this.readers = readers;
		this.settings = settings;
		this.google = google;
		this.kept = kept;
		this.door = door;
		this.clock = clock;
	}

	/**
	 * @param available   whether the server can offer it at all, which it cannot without its three settings
	 * @param state       {@code none} until he has given the permission, {@code connecting} until the first writing is done,
	 *                    {@code on}, and {@code broken} where the permission or the calendar is gone
	 * @param what        {@code all} or {@code mine}; {@code all} where he has none
	 * @param lastWritten when something in it last changed, or null
	 */
	record OnGoogle(boolean available, String state, String what, Instant lastWritten) {
	}

	record Chosen(String what) {
	}

	record Started(String what, String language) {
	}

	record WhereToGo(String address) {
	}

	record NotComplete(String reason, List<String> missing) {
	}

	record Refused(String reason) {
	}

	@GetMapping("/api/me/google-calendar")
	OnGoogle his(@AuthenticationPrincipal WhoIsAsking.Member asking) {
		return of(memberOf(asking)).orElseGet(() -> new OnGoogle(settings.areSet(), "none", "all", null));
	}

	/**
	 * Where he is to go to give the permission. The two secrets are made here and neither is kept, only what they hash to.
	 *
	 * <p>Not where his calendar stands already: a second permission would leave the first calendar on whichever account it is
	 * on, with nobody to write into it. He takes it off first.
	 */
	@PostMapping(path = "/api/me/google-calendar/start", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> start(@AuthenticationPrincipal WhoIsAsking.Member asking, WhatWasSent<Started> sent)
			throws IOException {
		long member = memberOf(asking);
		Started typed = Optional.ofNullable(sent.read()).orElse(new Started(null, null));
		List<String> missing = new ArrayList<>();

		if (!isOneOf(CONTENTS, typed.what())) {
			missing.add("what");
		}

		if (!isOneOf(LANGUAGES, typed.language())) {
			missing.add("language");
		}

		if (!missing.isEmpty()) {
			return ResponseEntity.badRequest().body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, missing));
		}

		if (!settings.areSet()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
		}

		Optional<ResponseEntity<Refused>> tooMany = tooOften(member);

		if (tooMany.isPresent()) {
			return tooMany.get();
		}

		SecretToken state = SecretToken.fresh();
		SecretToken browser = SecretToken.fresh();

		if (db.sql("insert into google_calendar_start (competitor_id, state_sha256, browser_sha256, contents, language,"
						+ " expires_at) select c.id, :state, :browser, :what, :language, :until from competitor c"
						+ " where c.id = :member and not exists (select 1 from google_calendar g"
						+ " where g.competitor_id = c.id and g.state <> 'broken') for key share of c"
						+ " on conflict (competitor_id) do update set state_sha256 = excluded.state_sha256,"
						+ " browser_sha256 = excluded.browser_sha256, contents = excluded.contents,"
						+ " language = excluded.language, expires_at = excluded.expires_at")
				.param("state", state.hash()).param("browser", browser.hash()).param("what", typed.what())
				.param("language", typed.language()).param("until", Timestamp.from(clock.instant().plus(TO_COME_BACK)))
				.param("member", member).update() == 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT);
		}

		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie(browser.secret(), TO_COME_BACK))
				.body(new WhereToGo(google.whereHeIsAsked(state.secret(), browser.secret())));
	}

	private record WhoStarted(long member, String browser, String what, String language, boolean inTime, boolean active) {
	}

	/**
	 * HE IS BACK FROM GOOGLE, and is sent on to the page he started from, whatever came of it.
	 *
	 * <p>Only to that page of this portal, in one of its two languages: nothing that arrives here chooses the address.
	 */
	@GetMapping(HE_COMES_BACK_TO)
	ResponseEntity<Void> back(@RequestParam(defaultValue = "") String state, @RequestParam(defaultValue = "") String code,
			@RequestParam(defaultValue = "") String error,
			@CookieValue(name = THE_BROWSER_THAT_STARTED, defaultValue = "") String browser) {
		Instant now = clock.instant();

		/* SPENT BY BEING ASKED FOR, before anything is weighed: whatever is wrong with this attempt, there is no second. */
		Optional<WhoStarted> started = db.sql("delete from google_calendar_start s where s.state_sha256 = ?"
						+ " returning s.competitor_id, s.browser_sha256, s.contents, s.language, s.expires_at > ?, "
						+ AMemberIsActive.of("s.competitor_id", ZonedDateTime.now(clock)))
				.params(SecretToken.hashOf(state), Timestamp.from(now))
				.query((row, one) -> new WhoStarted(row.getLong(1), row.getString(2), row.getString(3), row.getString(4),
						row.getBoolean(5), row.getBoolean(6)))
				.optional();

		return onTo(started.map(WhoStarted::language).orElse("sr"),
				started.map(who -> cameOf(who, code, error, browser)).orElse("failed"));
	}

	private String cameOf(WhoStarted who, String code, String error, String browser) {
		if (!SecretToken.matches(browser, who.browser()) || !who.inTime() || !who.active()) {
			return "failed";
		}

		if (!error.isEmpty()) {
			return error.equals("access_denied") ? "refused" : "failed";
		}

		Answer given = google.permissionFor(code, browser);
		String grant = given.said("refresh_token");

		if (!given.is(How.DONE) || grant.isEmpty()) {
			return "failed";
		}

		/* HE MAY PERMIT LESS THAN HE WAS ASKED FOR, and Google says what he did permit. */
		if (!Set.of(given.said("scope").split(" ")).contains(GoogleCalendars.ONLY_WHAT_IT_MADE)) {
			google.giveBack(grant);
			return "refused";
		}

		String sealed = settings.key().seal(grant, who.member());

		/* A calendar that is broken is taken up again, and the permission it had is given back (V139); one that stands is not
		   touched, whoever opened this. */
		if (db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) select id, :what, :sealed"
						+ " from competitor where id = :member for key share"
						+ " on conflict (competitor_id) do update set contents = excluded.contents,"
						+ " sealed_grant = excluded.sealed_grant, state = 'connecting', failures = 0, retry_at = null,"
						+ " checked_at = null where google_calendar.state = 'broken'")
				.param("what", who.what()).param("sealed", sealed)
				.param("member", who.member()).update() == 0) {
			/* and this permission is one nobody is going to use */
			db.sql("insert into google_calendar_leaving (member, sealed_grant) values (?, ?)").params(who.member(), sealed)
					.update();

			return "failed";
		}

		kept.now(who.member());

		return "on";
	}

	private static ResponseEntity<Void> onTo(String language, String came) {
		return ResponseEntity.status(HttpStatus.FOUND)
				.location(URI.create("/" + language + "/google-kalendar?google=" + came))
				.header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO))
				.header("Referrer-Policy", "no-referrer")
				.cacheControl(CacheControl.noStore())
				.build();
	}

	/** What goes in from now on; the difference is written at once and not when the clock comes to it. */
	@PutMapping(path = "/api/me/google-calendar", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> choose(@AuthenticationPrincipal WhoIsAsking.Member asking, WhatWasSent<Chosen> sent)
			throws IOException {
		long member = memberOf(asking);
		Chosen typed = Optional.ofNullable(sent.read()).orElse(new Chosen(null));

		if (!isOneOf(CONTENTS, typed.what())) {
			return ResponseEntity.badRequest().body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, List.of("what")));
		}

		Optional<ResponseEntity<Refused>> tooMany = tooOften(member);

		if (tooMany.isPresent()) {
			return tooMany.get();
		}

		if (db.sql("update google_calendar set contents = ? where competitor_id = ?").params(typed.what(), member)
				.update() == 0) {
			throw nothingIsHere();
		}

		kept.now(member);

		return ResponseEntity.of(of(member));
	}

	/**
	 * Off his account and out of this portal. Here at once; at Google by a run that is started now and tried again until
	 * Google has heard it, so he does not wait and nothing is left behind because Google was slow.
	 */
	@DeleteMapping("/api/me/google-calendar")
	ResponseEntity<Void> takeItOff(@AuthenticationPrincipal WhoIsAsking.Member asking) {
		long member = memberOf(asking);

		/* with what he may have started in another window, which would otherwise bring it back */
		db.sql("delete from google_calendar_start where competitor_id = ?").param(member).update();
		db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
		kept.someoneHasLeft();

		return ResponseEntity.noContent().build();
	}

	private Optional<ResponseEntity<Refused>> tooOften(long member) {
		return door.aCalendarOnGoogle(member, new Refused(EmailConfirmationApi.TOO_MANY_ATTEMPTS));
	}

	private Optional<OnGoogle> of(long member) {
		return db.sql("select state, contents, last_written_at from google_calendar where competitor_id = ?")
				.param(member)
				.query((row, one) -> new OnGoogle(settings.areSet(), row.getString(1), row.getString(2),
						Optional.ofNullable(row.getTimestamp(3)).map(Timestamp::toInstant).orElse(null)))
				.optional();
	}

	private long memberOf(WhoIsAsking.Member asking) {
		return readers.activeMember(asking).orElseThrow(GoogleCalendarApi::nothingIsHere);
	}

	private static boolean isOneOf(Set<String> known, String said) {
		return said != null && known.contains(said);
	}

	private static String cookie(String value, Duration lasting) {
		return ResponseCookie.from(THE_BROWSER_THAT_STARTED, value).httpOnly(true).secure(true).path(HE_COMES_BACK_TO)
				.sameSite("Lax").maxAge(lasting).build().toString();
	}

	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}
}
