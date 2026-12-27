package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.domain.visits.VisitSource;
import com.btl.portal.domain.visits.VisitedPage;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * WHAT IS ADDED TO THE TOTALS OF V145, and what is not. Every case reads the tables whole, so that a total which
 * moved and should not have is as visible as one that did not move.
 */
@SpringBootTest
@Import({TestcontainersConfiguration.class, VisitCountApiTest.TheClockThisCaseUses.class})
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(properties = "btl.visits.counting=true")
@Transactional
class VisitCountApiTest {

	/** 23:30 in Belgrade on the 14th, which is 22:30 in Greenwich. */
	private static final Instant LATE_ON_THE_14TH = Instant.parse("2027-03-14T22:30:00Z");

	/** 00:30 in Belgrade on the 15th, while Greenwich is still on the 14th. */
	private static final Instant PAST_MIDNIGHT = Instant.parse("2027-03-14T23:30:00Z");

	private static final String A_COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
			+ " (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

	private static final String A_PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15"
			+ " (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

	static final class AClockTheCaseMoves extends Clock {

		private Instant now = LATE_ON_THE_14TH;

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisCaseUses {

		@Bean
		@Primary
		AClockTheCaseMoves aClockOfTheVisits() {
			return new AClockTheCaseMoves();
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	@Autowired
	private VisitCounter counter;

	@BeforeEach
	void itIsLateOnThe14th() {
		clock.now = LATE_ON_THE_14TH;
	}

	private MockHttpServletResponse said(String body, String browser, Cookie session) throws Exception {
		MockHttpServletRequestBuilder asking = post("/api/visits").with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content(body);

		if (browser != null) {
			asking.header("User-Agent", browser);
		}

		if (session != null) {
			asking.cookie(session);
		}

		return http.perform(asking).andReturn().getResponse();
	}

	private MockHttpServletResponse said(String body) throws Exception {
		return said(body, A_COMPUTER, null);
	}

	private Cookie signedInAs(String role) {
		String email = role + "-poseta@primer.rs";
		long account = db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Mira', 'Poseta', ?, (select id from role where code = ?)) returning id")
				.params(email, role).query(Long.class).single();
		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values (?, ?, ?, ?, ?)")
				.params(account, session.hash(), Timestamp.from(clock.now.minus(Duration.ofDays(1))),
						Timestamp.from(clock.now), Timestamp.from(clock.now.plus(SessionLife.LASTS)))
				.update();

		return new Cookie(SessionCookie.NAME, session.secret());
	}

	private static String begins(String source, String page) {
		return "{\"source\":\"" + source + "\",\"page\":\"" + page + "\"}";
	}

	private static String goesOn(String day, String source, String first, boolean signedIn, String from, String to,
			String rest) {
		return "{\"begun\":{\"day\":\"" + day + "\",\"source\":\"" + source + "\",\"page\":\"" + first
				+ "\",\"signedIn\":" + signedIn + "},\"from\":\"" + from + "\",\"page\":\"" + to + "\"" + rest + "}";
	}

	/** Every row of the five tables of totals, in the order a reader would look for them. */
	private List<String> totals() {
		return db.sql("select 'visit ' || concat_ws(' ', day, source, first_page, signed_in, on_phone, visits, went_on,"
						+ " opened_registration) as said from visit_day"
						+ " union all select 'page ' || concat_ws(' ', day, page, signed_in, opened, went_on) from visit_page_day"
						+ " union all select 'hour ' || concat_ws(' ', day, hour, visits) from visit_hour"
						+ " union all select 'registration ' || concat_ws(' ', day, source, registrations)"
						+ " from visit_registration_day"
						+ " union all select 'post ' || concat_ws(' ', day, post, visits, registrations) from visit_post_day"
						+ " order by said")
				.query(String.class).list();
	}

	@Test
	void aVisitThatBeginsIsOneVisitOneOpeningAndOneHour() throws Exception {
		MockHttpServletResponse answer = said(begins("search", "calendar"));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answer.getContentAsString())
				.isEqualTo("{\"day\":\"2027-03-14\",\"signedIn\":false,\"source\":\"search\"}");
		assertThat(totals()).containsExactly("hour 2027-03-14 23 1", "page 2027-03-14 calendar f 1 0",
				"visit 2027-03-14 search calendar f f 1 0 0");
	}

	@Test
	void theSameAgainAddsToTheSameRowsAndAnythingElseToOnesOfItsOwn() throws Exception {
		said(begins("search", "calendar"));
		said(begins("search", "calendar"));
		said(begins("direct", "calendar"));
		said(begins("search", "home"));
		said(begins("search", "calendar"), A_PHONE, null);

		assertThat(totals()).containsExactly("hour 2027-03-14 23 5", "page 2027-03-14 calendar f 4 0",
				"page 2027-03-14 home f 1 0", "visit 2027-03-14 direct calendar f f 1 0 0",
				"visit 2027-03-14 search calendar f f 2 0 0", "visit 2027-03-14 search calendar f t 1 0 0",
				"visit 2027-03-14 search home f f 1 0 0");
	}

	/** The day and the hour are Belgrade's: Greenwich is on the 14th yet. */
	@Test
	void pastMidnightInBelgradeIsTheNextDay() throws Exception {
		clock.now = PAST_MIDNIGHT;

		assertThat(said(begins("direct", "home")).getContentAsString()).contains("\"day\":\"2027-03-15\"");
		assertThat(totals()).containsExactly("hour 2027-03-15 0 1", "page 2027-03-15 home f 1 0",
				"visit 2027-03-15 direct home f f 1 0 0");
	}

	@Test
	void theSecondPageIsCountedOnTheVisitAndOnThePageItWasOpenedFrom() throws Exception {
		said(begins("facebook", "home"));

		MockHttpServletResponse answer = said(goesOn("2027-03-14", "facebook", "home", false, "home", "event", ",\"second\":true"));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answer.getContentAsString()).as("no new visit was begun").isEmpty();

		said(goesOn("2027-03-14", "facebook", "home", false, "event", "team", ""));

		assertThat(totals()).containsExactly("hour 2027-03-14 23 1", "page 2027-03-14 event f 1 1",
				"page 2027-03-14 home f 1 1", "page 2027-03-14 team f 1 0", "visit 2027-03-14 facebook home f f 1 1 0");
	}

	/** Two visits stand under different words, and what one of them does is written to that one. */
	@Test
	void whatAVisitDoesGoesToItsOwnRowAndToNoOther() throws Exception {
		Cookie his = signedInAs("competitor");

		said(begins("facebook", "home"));
		said(begins("direct", "home"));
		said(begins("facebook", "calendar"));
		said(begins("facebook", "home"), A_PHONE, null);
		said(begins("facebook", "home"), A_COMPUTER, his);

		said(goesOn("2027-03-14", "facebook", "home", false, "home", "register", ",\"second\":true,\"form\":true"));

		assertThat(totals()).filteredOn(row -> row.startsWith("visit")).containsExactly(
				"visit 2027-03-14 direct home f f 1 0 0", "visit 2027-03-14 facebook calendar f f 1 0 0",
				"visit 2027-03-14 facebook home f f 1 1 1", "visit 2027-03-14 facebook home f t 1 0 0",
				"visit 2027-03-14 facebook home t f 1 0 0");
	}

	/** Whatever is asked, a row never says that more visits went on than there were. */
	@Test
	void noRowSaysMoreVisitsWentOnThanBegan() throws Exception {
		String more = goesOn("2027-03-14", "facebook", "home", false, "home", "register", ",\"second\":true,\"form\":true");

		said(more);
		assertThat(totals()).as("a visit that never began").noneMatch(row -> row.startsWith("visit"));

		said(begins("facebook", "home"));
		said(more);
		said(more);
		assertThat(totals()).contains("visit 2027-03-14 facebook home f f 1 1 1");
	}

	@Test
	void theRegistrationIsOpenedByAVisitOnceAndByNoOtherPage() throws Exception {
		said(begins("direct", "register"));
		said(begins("direct", "register"));
		said(goesOn("2027-03-14", "direct", "register", false, "register", "home", ",\"form\":true"));
		assertThat(totals()).contains("visit 2027-03-14 direct register f f 2 0 2");

		said(begins("direct", "home"));
		said(goesOn("2027-03-14", "direct", "home", false, "home", "event", ",\"form\":true"));
		said(goesOn("2027-03-14", "direct", "home", false, "event", "register", ""));
		assertThat(totals()).as("another page, and the registration a second time")
				.contains("visit 2027-03-14 direct home f f 1 0 0");

		said(goesOn("2027-03-14", "direct", "home", false, "event", "register", ",\"form\":true"));
		assertThat(totals()).contains("visit 2027-03-14 direct home f f 1 0 1");
	}

	/** THE RULE FOR WHOEVER SIGNS IN HALF WAY: the visit stays on the side it began on, and so do its pages. */
	@Test
	void whoeverSignsInHalfWayStaysWhereHeBeganAndSoDoesWhoeverSignsOut() throws Exception {
		Cookie his = signedInAs("competitor");

		assertThat(said(begins("direct", "home")).getContentAsString()).contains("\"signedIn\":false");
		said(goesOn("2027-03-14", "direct", "home", false, "home", "myResults", ",\"second\":true"), A_COMPUTER, his);

		assertThat(totals()).containsExactly("hour 2027-03-14 23 1", "page 2027-03-14 home f 1 1",
				"page 2027-03-14 myResults f 1 0", "visit 2027-03-14 direct home f f 1 1 0");

		assertThat(said(begins("direct", "team"), A_COMPUTER, his).getContentAsString()).contains("\"signedIn\":true");
		said(goesOn("2027-03-14", "direct", "team", true, "team", "event", ",\"second\":true"));

		assertThat(totals()).contains("page 2027-03-14 event t 1 0", "page 2027-03-14 team t 1 1",
				"visit 2027-03-14 direct team t f 1 1 0");
	}

	/** Left open over midnight, the next page is a new visit of the new day, and what it says of yesterday is not taken. */
	@Test
	void aPageOpenedAfterMidnightBeginsAVisitOfItsOwn() throws Exception {
		said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"270314\"}");
		List<String> yesterday = totals();
		clock.now = PAST_MIDNIGHT;

		MockHttpServletResponse answer = said(goesOn("2027-03-14", "facebook", "home", true, "home", "register",
				",\"second\":true,\"form\":true,\"post\":\"270314\""));

		assertThat(answer.getContentAsString())
				.isEqualTo("{\"day\":\"2027-03-15\",\"signedIn\":false,\"source\":\"direct\"}");
		assertThat(totals()).containsAll(yesterday).filteredOn(row -> row.contains("2027-03-15"))
				.containsExactly("hour 2027-03-15 0 1", "page 2027-03-15 register f 1 0",
						"visit 2027-03-15 direct register f f 1 0 1");

		clock.now = PAST_MIDNIGHT.plus(Duration.ofDays(1));
		assertThat(said(goesOn("2027-03-15", "direct", "home", false, "home", "event", ""), A_PHONE,
				signedInAs("competitor")).getContentAsString()).contains("\"signedIn\":true");
		assertThat(totals()).contains("visit 2027-03-16 direct event t t 1 0 0");
	}

	/** A refresh opens no page a second time and a new tab opens one; neither is counted in the hour, or for a post. */
	@Test
	void whatIsOpenedAgainFromThePortalStandsApart() throws Exception {
		said("{\"source\":\"reopened\",\"page\":\"home\",\"again\":true,\"post\":\"270314\"}");
		assertThat(totals()).containsExactly("visit 2027-03-14 reopened home f f 1 0 0");

		said("{\"source\":\"reopened\",\"page\":\"event\",\"again\":false}");
		said(goesOn("2027-03-14", "reopened", "home", false, "home", "team", ",\"second\":true"));
		assertThat(totals()).containsExactly("page 2027-03-14 event f 1 0", "page 2027-03-14 home f 0 1",
				"page 2027-03-14 team f 1 0", "visit 2027-03-14 reopened event f f 1 0 0",
				"visit 2027-03-14 reopened home f f 1 1 0");
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"{}",
			"{\"source\":\"direct\"}",
			"{\"page\":\"home\"}",
			"{\"source\":\"direct\",\"page\":\"/sr/takmicar/000027\"}",
			"{\"source\":\"https://www.facebook.com/\",\"page\":\"home\"}",
			"{\"source\":\"unknown\",\"page\":\"home\"}",
			"{\"begun\":{\"source\":\"direct\",\"page\":\"home\",\"signedIn\":false},\"from\":\"home\",\"page\":\"event\"}",
			"{\"begun\":{\"day\":\"2027-03-14\",\"source\":\"direct\",\"page\":\"home\"},\"from\":\"home\",\"page\":\"event\"}",
			"{\"begun\":{\"day\":\"2027-03-14\",\"source\":\"x\",\"page\":\"home\",\"signedIn\":false},\"from\":\"home\",\"page\":\"event\"}",
			"{\"begun\":{\"day\":\"2027-03-14\",\"source\":\"direct\",\"page\":\"x\",\"signedIn\":false},\"from\":\"home\",\"page\":\"event\"}",
			"{\"begun\":{\"day\":\"2027-03-14\",\"source\":\"direct\",\"page\":\"home\",\"signedIn\":false},\"from\":\"x\",\"page\":\"event\"}",
			"{\"begun\":{\"day\":\"2027-03-14\",\"source\":\"direct\",\"page\":\"home\",\"signedIn\":false},\"from\":\"home\",\"page\":\"x\"}",
			"{\"begun\":{\"day\":\"juče\",\"source\":\"direct\",\"page\":\"home\",\"signedIn\":false},\"from\":\"home\",\"page\":\"event\"}",
			"nije json"})
	void whatIsNotAWordOfAListIsRefusedAndNothingIsWritten(String body) throws Exception {
		assertThat(said(body).getStatus()).isEqualTo(400);
		assertThat(totals()).isEmpty();
	}

	@Test
	void theWritingIsRefusedWithoutTheTokenAndReadingIsNotOpened() throws Exception {
		assertThat(http.perform(post("/api/visits").contentType(MediaType.APPLICATION_JSON).header("User-Agent", A_COMPUTER)
				.content(begins("direct", "home"))).andReturn().getResponse().getStatus()).isEqualTo(403);
		assertThat(http.perform(get("/api/visits"))
				.andReturn().getResponse().getStatus()).isEqualTo(401);
		assertThat(totals()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({"moderator, 204", "superadmin, 204", "competitor, 200", "visitor, 200"})
	void whoeverRunsThePortalIsNotCounted(String role, int answered) throws Exception {
		Cookie session = signedInAs(role);

		assertThat(said(begins("direct", "home"), A_COMPUTER, session).getStatus()).isEqualTo(answered);
		assertThat(said(goesOn("2027-03-14", "direct", "home", false, "home", "event", ""), A_COMPUTER, session).getStatus())
				.isEqualTo(answered);
		assertThat(totals().isEmpty()).isEqualTo(answered == 204);
	}

	@Test
	void aMachineIsNotCountedAndNeitherIsWhoeverSaysNothingOfHimself() throws Exception {
		assertThat(said(begins("direct", "home"), "facebookexternalhit/1.1", null).getStatus()).isEqualTo(204);
		assertThat(said(begins("direct", "home"), null, null).getStatus()).isEqualTo(204);
		assertThat(totals()).isEmpty();
	}

	/**
	 * A LINE NO BROWSER WOULD SEND is written nowhere: every column of every total is read here. With a zero in it the
	 * request is refused before the route is reached; a hundred thousand letters long, it is one more visit from a computer.
	 */
	@Test
	void aBrowserLineWithAZeroIsRefusedAndOneWithoutAnEndIsAVisitAndNeitherIsWritten() throws Exception {
		assertThat(said(begins("direct", "home"), "Mozilla/5.0 \0 of a stranger", null).getStatus()).isEqualTo(400);
		assertThat(totals()).isEmpty();

		assertThat(said(begins("direct", "home"), "Mozilla/5.0 " + "of a stranger ".repeat(8_000), null).getStatus())
				.isEqualTo(200);

		assertThat(totals()).containsExactly("hour 2027-03-14 23 1", "page 2027-03-14 home f 1 0",
				"visit 2027-03-14 direct home f f 1 0 0");
	}

	@Test
	void aPostIsCountedByItsMarkAndAnInventedOneIsStillAVisit() throws Exception {
		for (String mark : List.of("270314", "270314", "270314b", "270315", "250101", "medalje")) {
			said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"" + mark + "\"}");
		}

		assertThat(totals()).contains("visit 2027-03-14 facebook home f f 6 0 0").filteredOn(row -> row.startsWith("post"))
				.containsExactly("post 2027-03-14 270314 2 0", "post 2027-03-14 270314b 1 0");
	}

	/** The ceiling is of one day, it keeps out a new mark and not one that stands, and the next day begins anew. */
	@Test
	void oneDayTakesFortyPostsAndNoMore() throws Exception {
		LocalDate day = LocalDate.of(2027, 3, 13);

		for (int one = 0; one < VisitCounter.MOST_POSTS_A_DAY; one++) {
			String mark = day.minusDays(one).format(DateTimeFormatter.ofPattern("yyMMdd"));
			said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"" + mark + "\"}");
		}

		said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"270314\"}");
		said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"270313\"}");
		assertThat(totals()).filteredOn(row -> row.startsWith("post")).hasSize(40)
				.contains("post 2027-03-14 270313 2 0").noneMatch(row -> row.contains(" 270314 "));

		clock.now = PAST_MIDNIGHT;
		said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"270314\"}");
		assertThat(totals()).contains("post 2027-03-15 270314 1 0");
	}

	@Test
	void aRegistrationIsCountedUnderWhereItsVisitCameFrom() throws Exception {
		said("{\"source\":\"facebook\",\"page\":\"home\",\"post\":\"270314\"}");
		counter.aRegistration("facebook", "270314");
		counter.aRegistration("facebook", null);
		counter.aRegistration(null, null);
		counter.aRegistration("somewhere", "270312");
		clock.now = PAST_MIDNIGHT;
		counter.aRegistration("search", "270314");

		assertThat(totals()).filteredOn(row -> row.startsWith("registration") || row.startsWith("post")).containsExactly(
				"post 2027-03-14 270314 1 1", "post 2027-03-15 270314 0 1", "registration 2027-03-14 facebook 2",
				"registration 2027-03-14 unknown 2", "registration 2027-03-15 search 1");
	}

	/** Nothing about whoever asks is said in the log, whatever becomes of what he sent. */
	@Test
	void nothingAboutTheCallerIsLogged(CapturedOutput log) throws Exception {
		said(begins("direct", "home"));
		said("{\"source\":\"/sr/takmicar/000027\",\"page\":\"home\"}");

		assertThat(log.getOut()).doesNotContain("000027").doesNotContain("AppleWebKit").doesNotContain("127.0.0.1");
	}

	@Test
	void everyWordTheServerKnowsIsTaken() throws Exception {
		for (VisitSource source : VisitSource.values()) {
			assertThat(said(begins(source.code(), "home")).getStatus()).as(source.code()).isEqualTo(200);
		}

		for (VisitedPage page : VisitedPage.values()) {
			assertThat(said(begins("direct", page.code())).getStatus()).as(page.code()).isEqualTo(200);
		}
	}
}
