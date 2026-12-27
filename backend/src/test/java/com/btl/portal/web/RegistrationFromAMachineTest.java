package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.registration.FormStamp;
import com.btl.portal.domain.season.SeasonClock;
import com.icegreen.greenmail.junit5.GreenMailExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.extension.RegisterExtension;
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
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE HIDDEN FIELD AND THE SHORTEST TIME (owner, 27.12.2026, „Uradi korak 1"), measured on the route: a
 * registration that looks like a machine's is answered a refusal, and no account, no member and no letter
 * come of it; the same person may send it again at once.
 *
 * <p>The clock stands where the case puts it, so the three seconds are measured to the millisecond.
 */
@SpringBootTest
@Import({TestcontainersConfiguration.class, RegistrationFromAMachineTest.TheClockThisCaseUses.class})
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(properties = "btl.calendar.secret=" + RegistrationFromAMachineTest.SECRET)
@Transactional
class RegistrationFromAMachineTest {

	@RegisterExtension
	static final GreenMailExtension SMTP = new GreenMailExtension(MailServerForACase.on(3338));

	static final String SECRET = "an-invented-secret-of-thirty-two-chars";

	private static final String ADDRESS = "covek.i.masina@primer.rs";

	private static final String PASSWORD = "trcim.kroz.sumu.2027";

	/** When the form of every case is opened. */
	private static final Instant OPENED = Instant.parse("2026-12-27T10:00:00Z");

	static final class AClockTheCaseMoves extends Clock {

		private Instant now = OPENED;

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
		AClockTheCaseMoves aClockOfTheRegistrationCase() {
			return new AClockTheCaseMoves();
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	private final ObjectMapper json = new ObjectMapper();

	@BeforeEach
	void theFormIsOpened() {
		clock.now = OPENED;
	}

	/** The body the screen sends, with the moment the server itself handed out for this form. */
	private Map<String, Object> aFilledForm() throws Exception {
		Map<String, Object> form = new LinkedHashMap<>();

		form.put("firstName", "Petar");
		form.put("lastName", "Petrovic");
		form.put("fatherName", "Milorad");
		form.put("birthDate", LocalDate.ofInstant(OPENED, SeasonClock.ZONE).minusYears(30).toString());
		form.put("gender", "M");
		form.put("beginner", true);
		form.put("email", ADDRESS);
		form.put("password", PASSWORD);
		form.put("passwordRepeat", PASSWORD);
		form.put("address", "Ulica slobode 15/4");
		form.put("placeId", db.sql("select geonames_id from place order by rank limit 1").query(Long.class).single());
		form.put("idNumber", "AB1234567");
		form.put("shirtSize", "L");
		form.put("healthStatement", true);
		form.put("formOpened", handedOut());

		return form;
	}

	private String handedOut() throws Exception {
		MockHttpServletResponse answer = http.perform(get(RegistrationFormApi.ASKED_AT)).andReturn().getResponse();

		assertThat(answer.getStatus()).as("anybody may open the form").isEqualTo(200);

		return json.readTree(answer.getContentAsString()).path("formOpened").asString();
	}

	private MockHttpServletResponse sentAfter(long milliseconds, Map<String, Object> form) throws Exception {
		clock.now = OPENED.plusMillis(milliseconds);

		return http.perform(post("/api/registration").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(json.writeValueAsString(form)))
				.andReturn().getResponse();
	}

	private long accounts() {
		return db.sql("select count(*) from account where email = ?").param(ADDRESS).query(Long.class).single();
	}

	private void turnedAway(MockHttpServletResponse answer, String reason) throws Exception {
		assertThat(answer.getStatus()).as("never a success that is not one").isEqualTo(400);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"" + reason + "\"}");
		assertThat(accounts()).as("an account was written for what was turned away").isZero();
		assertThat(SMTP.getReceivedMessages()).as("a letter was sent for what was turned away").isEmpty();
	}

	@Test
	void theMomentHandedOutIsTheServersNowSignedWithTheSecretThatOutlivesARestart() throws Exception {
		assertThat(new FormStamp(SECRET).read(handedOut())).contains(OPENED);
	}

	@Test
	void aMillisecondBeforeThreeSecondsIsTooSoonAndTheSamePersonGetsInAMomentLater(CapturedOutput log)
			throws Exception {
		Map<String, Object> form = aFilledForm();

		turnedAway(sentAfter(2_999, form), "registrationNotSent");
		assertThat(log.getOut()).contains("the form was sent too soon after it was opened")
				.doesNotContain(ADDRESS).doesNotContain("Petrovic");

		assertThat(sentAfter(3_000, form).getStatus()).isEqualTo(204);
		assertThat(accounts()).isEqualTo(1);
	}

	@Test
	void aFormOpenedADayAgoIsStillAPersonsAndAMillisecondLaterItIsOpenedAgain(CapturedOutput log) throws Exception {
		Map<String, Object> form = aFilledForm();
		long aDay = 24 * 60 * 60 * 1000;

		turnedAway(sentAfter(aDay + 1, form), "registrationNotSentOpenAgain");
		assertThat(log.getOut()).contains("the moment the form was opened is no longer good");

		assertThat(sentAfter(aDay, form).getStatus()).isEqualTo(204);
	}

	@Test
	void aMomentAheadOfTheServersClockAsksForTheFormToBeOpenedAgain() throws Exception {
		Map<String, Object> form = aFilledForm();

		turnedAway(sentAfter(-1, form), "registrationNotSentOpenAgain");
		turnedAway(sentAfter(-600_000, form), "registrationNotSentOpenAgain");
		/* The very moment of opening is not ahead of it: it is only too soon. */
		turnedAway(sentAfter(0, form), "registrationNotSent");
	}

	/** A screen from before the stamp, and a machine that leaves the field out: the same answer. */
	@Test
	void aBodyWithNoMomentFieldAtAllIsABare400AndNothingIsWritten(CapturedOutput log) throws Exception {
		Map<String, Object> old = aFilledForm();

		old.remove("formOpened");
		old.remove("formCheck");

		MockHttpServletResponse answer = sentAfter(60_000, old);

		/* 400 and not 403, which `askTheServer.ts` would send a second time; no reason, so that the
		   screen from before the stamp says that the fault is ours and not that an answer is wrong. */
		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(answer.getContentAsString()).isEmpty();

		assertThat(accounts()).isZero();
		assertThat(SMTP.getReceivedMessages()).isEmpty();
		assertThat(log.getOut()).contains("the form that sent it has no moment of opening")
				.doesNotContain(ADDRESS).doesNotContain("Petrovic");

	}

	@Test
	void theFieldNobodySeesFilledInIsAMachinesAndEmptiedItIsNot(CapturedOutput log) throws Exception {
		Map<String, Object> form = aFilledForm();

		form.put("formCheck", "http://a-shop.invalid");
		turnedAway(sentAfter(60_000, form), "registrationNotSent");
		assertThat(log.getOut()).contains("the field nobody sees was filled in")
				.doesNotContain(ADDRESS).doesNotContain("a-shop");

		form.put("formCheck", " ");
		turnedAway(sentAfter(60_000, form), "registrationNotSent");

		form.put("formCheck", "");
		assertThat(sentAfter(60_000, form).getStatus()).isEqualTo(204);
	}

	@Test
	void noMomentOrOneThisServerNeverWroteAsksForTheFormToBeOpenedAgain(CapturedOutput log) throws Exception {
		Map<String, Object> form = aFilledForm();

		for (Object written : new Object[] {"", "1000.not-ours", Long.toString(OPENED.toEpochMilli() - 60_000),
				new FormStamp("").openedAt(OPENED.minusSeconds(60))}) {
			form.put("formOpened", written);
			turnedAway(sentAfter(60_000, form), "registrationNotSentOpenAgain");
		}

		assertThat(log.getOut()).contains("the moment the form was opened could not be read")
				.doesNotContain(ADDRESS);
	}

	@Test
	void whatIsTurnedAwayIsTurnedAwayBeforeTheFormIsRead() throws Exception {
		Map<String, Object> form = new LinkedHashMap<>();

		form.put("formOpened", handedOut());
		form.put("formCheck", "x");

		turnedAway(sentAfter(60_000, form), "registrationNotSent");
	}
}
