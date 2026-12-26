package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.calendar.AnotherReader;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import net.fortuna.ical4j.model.component.VEvent;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * WHO IS THERE AND WHAT IS RUN, for every case about the calendar in a phone.
 *
 * <p>Each line refuses one wrong source:
 *
 * <ul>
 * <li><b>The one who asks is never the first of anything.</b> {@link #SOMEBODY_ELSE} has the lowest key, is active,
 * has a calendar of his own and is going to a race the asker is not, so „the first member", „the first calendar" and
 * „any announcement" each give another answer.
 * <li><b>The day it is read is not the day it is written.</b> The clock of the server stands on 15.09.2026 in Belgrade
 * (and still on 14.09. by UTC), while the database writes its moments by the real day.
 * <li><b>An event nobody goes to</b> stands beside them, so the whole calendar and the chosen one differ.
 * </ul>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, ACalendarOfACase.TheClockTheseCasesUse.class})
@Transactional
abstract class ACalendarOfACase {

	static final Instant NOW = Instant.parse("2026-09-14T22:30:00Z");

	/** Where the portal is, as {@code application.properties} ships it. */
	static final String PORTAL = "https://balkanskatrkackaliga.net";

	static final String SOMEBODY_ELSE = "000005";

	static final String ASKER = "000010";

	static final String LAPSED = "000040";

	static final String THE_ASKER = "kalendar-takmicar@primer.rs";

	static final String THE_OTHER = "kalendar-drugi@primer.rs";

	static final String THE_LAPSED = "kalendar-istekao@primer.rs";

	static final String NEVER_PAID = "kalendar-nikad-placeno@primer.rs";

	/** An account of the competitor's role that names no member. */
	static final String A_GUEST = "kalendar-gost@primer.rs";

	static final String A_MODERATOR = "kalendar-moderator@primer.rs";

	@Autowired
	MockMvc http;

	@Autowired
	JdbcClient db;

	@Autowired
	Clock clock;

	private final Map<String, SecretToken> sessions = new LinkedHashMap<>();

	private int issued;

	/** One race, and the asker is not going to it. */
	long othersEvent;

	/** One race, on 03.03.2027, and the asker is going to it. */
	long hisEvent;

	long hisRace;

	/** Two mornings, 05. and 06.06.2027, a race on each; nobody has said anything about it. */
	long twoDays;

	long firstMorning;

	long secondMorning;

	@BeforeEach
	void whoIsThereAndWhatIsRun() {
		member(SOMEBODY_ELSE, true);
		member(ASKER, true);
		member(LAPSED, false);

		othersEvent = event("tudja-trka", "Tuđa trka", "2027-02-02");
		going(race(othersEvent, "Tuđih 5", "2027-02-02"), SOMEBODY_ELSE);

		hisEvent = event("njegova-trka", "Njegova trka, jutarnja", "2027-03-03");
		hisRace = race(hisEvent, "Njegovih 10", "2027-03-03");
		going(hisRace, ASKER);

		twoDays = event("dva-jutra", "Dva jutra", "2027-06-05");
		firstMorning = race(twoDays, "Prvo jutro", "2027-06-05");
		secondMorning = race(twoDays, "Drugo jutro", "2027-06-06");

		account(THE_OTHER, "competitor", idOf(SOMEBODY_ELSE));
		account(THE_ASKER, "competitor", idOf(ASKER));
		account(THE_LAPSED, "competitor", idOf(LAPSED));
		account(NEVER_PAID, "competitor", member(null, false));
		account(A_GUEST, "competitor", null);
		account(A_MODERATOR, "moderator", null);

		aDayPasses();
	}

	long event(String slug, String name, String day) {
		return db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, ?::date, (select id from place where rank = 1), 'race', false, '', '')"
						+ " returning id")
				.params(slug, name, day).query(Long.class).single();
	}

	long race(long event, String name, String day) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, ?, false, ?::date, 'length', 0, 10.00, 120, 0) returning id")
				.params(event, name, day).query(Long.class).single();
	}

	void going(long race, String memberNumber) {
		db.sql("insert into attending (race_id, competitor_id) values (?, ?)").params(race, idOf(memberNumber)).update();
	}

	long idOf(String memberNumber) {
		return db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).single();
	}

	long member(String number, boolean feeStanding) {
		long member = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown, father_name,"
						+ " address, shirt_size, health_statement_at) values (?, 'Probni', 'Probic', 'M',"
						+ " date '1990-01-01', (select id from place where rank = 1), 2027, ?, '', false, 'none',"
						+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, "ca1e" + String.format("%012x", ++issued)).query(Long.class).single();

		if (feeStanding) {
			HeldOn.activeAt(db, member, NOW.atZone(SeasonClock.ZONE));
		}

		return member;
	}

	private void account(String email, String role, Long member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni', 'Probic',"
				+ " ?, (select id from role where code = ?), ?)").params(email, role, member).update();
		sessions.put(email, ASessionOfACase.openFor(db, email, clock.instant()));
	}

	MockHttpServletResponse as(String email, MockHttpServletRequestBuilder asking) throws Exception {
		return http.perform(asking.with(csrf()).cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse();
	}

	MockHttpServletResponse hisCalendar(String email) throws Exception {
		return as(email, get("/api/me/calendar"));
	}

	static MockHttpServletRequestBuilder choosing(String body) {
		return put("/api/me/calendar").contentType(MediaType.APPLICATION_JSON).content(body);
	}

	MockHttpServletResponse chooses(String email, String contents) throws Exception {
		return as(email, choosing("{\"contents\":\"" + contents + "\"}"));
	}

	MockHttpServletResponse asksForANewAddress(String email) throws Exception {
		return as(email, post("/api/me/calendar/address"));
	}

	void saysHeIsGoing(String email, long race) throws Exception {
		assertThat(as(email, put("/api/attendance/" + race)).getStatus()).isEqualTo(204);
	}

	void saysHeIsNotGoing(String email, long race) throws Exception {
		assertThat(as(email, delete("/api/attendance/" + race)).getStatus()).isEqualTo(204);
	}

	static String addressIn(MockHttpServletResponse answered) throws Exception {
		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(200);

		return JsonPath.read(answered.getContentAsString(), "$.address");
	}

	/** Sets the calendar up and gives its address, as the member is given it. */
	String addressOf(String email, String contents) throws Exception {
		return addressIn(chooses(email, contents));
	}

	/** What the phone does: no session, no token, only the address. */
	MockHttpServletResponse reads(String address) throws Exception {
		return http.perform(get(java.net.URI.create(address))).andReturn().getResponse();
	}

	/** The events of the calendar at that address, by the number their UID carries, as another reader sees them. */
	Map<Long, VEvent> eventsAt(String address) throws Exception {
		MockHttpServletResponse answered = reads(address);

		assertThat(answered.getStatus()).isEqualTo(200);

		List<VEvent> events = AnotherReader.eventsIn(answered.getContentAsByteArray());

		return events.stream().collect(Collectors.toMap(one -> Long.valueOf(
				AnotherReader.said(one, "UID").replaceAll("^dogadjaj-(\\d+)@balkanskatrkackaliga\\.net$", "$1")),
				Function.identity()));
	}

	/** Everything written so far was written a day earlier, so a change of a case is not of the second before it. */
	void aDayPasses() {
		db.sql("update btl_event set changed_at = changed_at - interval '1 day'").update();
		db.sql("update calendar_address set changed_at = changed_at - interval '1 day',"
				+ " contents_since = contents_since - interval '1 day'").update();
		db.sql("update calendar_cancelled set cancelled_at = cancelled_at - interval '1 day'").update();
	}

	static int numberOf(VEvent one) {
		return Integer.parseInt(AnotherReader.said(one, "SEQUENCE"));
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock aClockFixedTheNightBelgradeCrossesIntoTomorrow() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}
}
