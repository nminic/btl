package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.Properties;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * HOW OFTEN ONE ACCOUNT MAY ASK TO MOVE ITS ADDRESS, at the number the portal ships with: the setting is read out of
 * {@code src/main/resources} and put back over the test-wide one, the shape {@link AttemptsAtTheDoorTest} has.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class EmailChangeAttemptsTest {

	private static final String SETTING = "btl.attempts.address-changes-per-hour";

	private static final String PASSWORD = "trcim.kroz.sumu.2027";

	private static final String PER_ADDRESS = "btl.attempts.confirmation-letters-per-hour";

	@DynamicPropertySource
	static void theNumberThePortalShipsWith(DynamicPropertyRegistry settings) throws IOException {
		Properties shipped = new Properties();

		try (Reader reading = Files.newBufferedReader(Path.of("src", "main", "resources", "application.properties"))) {
			shipped.load(reading);
		}

		assertThat(shipped.getProperty(SETTING)).isNotNull();
		settings.add(SETTING, () -> shipped.getProperty(SETTING));
		settings.add(PER_ADDRESS, () -> shipped.getProperty(PER_ADDRESS));
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	private String sessionOf(String email, String code) {
		db.sql("insert into account (first_name, last_name, email, role_id, password_hash, email_confirmed_at, competitor_id)"
						+ " select 'Probni', 'Probic', ?, (select id from role where code = 'competitor'), ?, now(), him.id"
						+ " from (select id from competitor where referral_code = ?) him")
				.params(email, new StoredPassword().of(PASSWORD), member(code)).update();

		return ASessionOfACase.openFor(db, email, clock.instant()).secret();
	}

	private String member(String code) {
		db.sql("insert into competitor (first_name, last_name, gender, birth_date, place_id, first_season, referral_code, bio,"
						+ " profile_hidden, birthday_shown, father_name, address, shirt_size, health_statement_at) values"
						+ " ('Probni', 'Probic', 'M', date '1990-01-01', (select id from place where rank = 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', now())")
				.param(code).update();

		return code;
	}

	private MockHttpServletResponse ask(String session, String email, String password) throws Exception {
		return http.perform(put("/api/me/email").with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\": \"" + email + "\", \"password\": \"" + password + "\"}"))
				.andReturn().getResponse();
	}

	@Test
	void theSixthRequestOfOneAccountInAnHourIsRefusedWhateverTheFirstFiveWereToldAndNobodyElsesIs() throws Exception {
		doNothing().when(postman).send(any(Said.class), anyString());
		String his = sessionOf("cesto@pokusaji.rs", "7d00000000000001");
		String another = sessionOf("retko@pokusaji.rs", "7d00000000000002");

		assertThat(ask(his, "nije-adresa", PASSWORD).getStatus()).as("not an address, so not a request").isEqualTo(400);
		assertThat(ask(his, "retko@pokusaji.rs", PASSWORD).getStatus()).isEqualTo(409);
		assertThat(ask(his, "nova@pokusaji.rs", "pogresna-lozinka").getStatus()).isEqualTo(400);

		/* Each request that goes through hands back the cookie the next one is sent with. */
		for (int i = 0; i < 3; i++) {
			MockHttpServletResponse sent = ask(his, "nova-" + i + "@pokusaji.rs", PASSWORD);
			assertThat(sent.getStatus()).isEqualTo(204);
			his = sent.getCookie(SessionCookie.NAME).getValue();
		}

		MockHttpServletResponse sixth = ask(his, "nova@pokusaji.rs", PASSWORD);
		assertThat(sixth.getStatus() + sixth.getContentAsString()).isEqualTo("429{\"reason\":\"tooManyAttempts\"}");
		assertThat(Integer.parseInt(sixth.getHeader(HttpHeaders.RETRY_AFTER))).isBetween(3000, 3600);
		verify(postman, times(3)).send(any(Said.class), anyString());

		assertThat(ask(another, "nova@pokusaji.rs", PASSWORD).getStatus()).isEqualTo(204);
	}

	/**
	 * AND THE ADDRESS THE LETTERS GO TO IS COUNTED TOO, over every account that names it, at the number of the other doors
	 * (finding S2 of the security review of PR 1015): three, however many accounts ask and however it is written. The
	 * fourth is told what the sixth of one account is told, and another address is not shut.
	 */
	@Test
	void theFourthRequestForOneAddressInAnHourIsRefusedWhoeverAsksAndAnotherAddressIsNot() throws Exception {
		doNothing().when(postman).send(any(Said.class), anyString());
		String first = sessionOf("prvi@pokusaji.rs", "7d00000000000003");
		String second = sessionOf("drugi@pokusaji.rs", "7d00000000000004");

		assertThat(ask(first, "meta@pokusaji.rs", PASSWORD).getStatus()).isEqualTo(204);
		assertThat(ask(second, "META@pokusaji.rs ", PASSWORD).getStatus()).isEqualTo(204);
		String firstAgain = ASessionOfACase.openFor(db, "prvi@pokusaji.rs", clock.instant()).secret();
		assertThat(ask(firstAgain, "Meta@Pokusaji.rs", PASSWORD).getStatus()).isEqualTo(204);

		MockHttpServletResponse fourth = ask(sessionOf("treci@pokusaji.rs", "7d00000000000005"), "meta@pokusaji.rs",
				PASSWORD);
		assertThat(fourth.getStatus() + fourth.getContentAsString()).isEqualTo("429{\"reason\":\"tooManyAttempts\"}");
		assertThat(Integer.parseInt(fourth.getHeader(HttpHeaders.RETRY_AFTER))).isBetween(3000, 3600);
		verify(postman, times(3)).send(any(Said.class), anyString());

		assertThat(ask(sessionOf("cetvrti@pokusaji.rs", "7d00000000000006"), "druga-meta@pokusaji.rs", PASSWORD)
				.getStatus()).isEqualTo(204);
	}

	/**
	 * WHAT IS COUNTED AGAINST AN ADDRESS IS A LETTER TO IT (finding N2 of the review of PR 1022): wrong passwords send
	 * none, so they cannot shut an address for whoever it belongs to.
	 */
	@Test
	void requestsThatSendNoLetterDoNotCountAgainstTheAddress() throws Exception {
		doNothing().when(postman).send(any(Said.class), anyString());
		String guessing = sessionOf("pogadja@pokusaji.rs", "7d00000000000007");

		for (int i = 0; i < 3; i++) {
			assertThat(ask(guessing, "zeljena@pokusaji.rs", "pogresna-lozinka").getStatus()).isEqualTo(400);
		}

		assertThat(ask(sessionOf("vlasnik@pokusaji.rs", "7d00000000000008"), "zeljena@pokusaji.rs", PASSWORD).getStatus())
				.isEqualTo(204);
		verify(postman, times(1)).send(any(Said.class), anyString());
	}

	/**
	 * AND IT IS A COUNT OF ITS OWN (finding N4 of the review of PR 1022): the confirmation letters asked for one address,
	 * which anybody may ask without signing in, do not use up the letters by which an account moves to it.
	 */
	@Test
	void theConfirmationLettersAskedForAnAddressAreCountedApart() throws Exception {
		doNothing().when(postman).send(any(Said.class), anyString());

		for (int i = 0; i < 3; i++) {
			assertThat(http.perform(post("/api/email-confirmation/resend").with(csrf())
							.contentType(MediaType.APPLICATION_JSON).content("{\"email\": \"dva-brojaca@pokusaji.rs\"}"))
					.andReturn().getResponse().getStatus()).isLessThan(300);
		}

		assertThat(ask(sessionOf("seli@pokusaji.rs", "7d00000000000009"), "dva-brojaca@pokusaji.rs", PASSWORD).getStatus())
				.isEqualTo(204);
	}
}
