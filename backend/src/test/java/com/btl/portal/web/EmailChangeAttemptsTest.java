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

	@DynamicPropertySource
	static void theNumberThePortalShipsWith(DynamicPropertyRegistry settings) throws IOException {
		Properties shipped = new Properties();

		try (Reader reading = Files.newBufferedReader(Path.of("src", "main", "resources", "application.properties"))) {
			shipped.load(reading);
		}

		assertThat(shipped.getProperty(SETTING)).isNotNull();
		settings.add(SETTING, () -> shipped.getProperty(SETTING));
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

		for (int i = 0; i < 3; i++) {
			assertThat(ask(his, "nova-" + i + "@pokusaji.rs", PASSWORD).getStatus()).isEqualTo(204);
		}

		MockHttpServletResponse sixth = ask(his, "nova@pokusaji.rs", PASSWORD);
		assertThat(sixth.getStatus() + sixth.getContentAsString()).isEqualTo("429{\"reason\":\"tooManyAttempts\"}");
		assertThat(Integer.parseInt(sixth.getHeader(HttpHeaders.RETRY_AFTER))).isBetween(3000, 3600);
		verify(postman, times(3)).send(any(Said.class), anyString());

		assertThat(ask(another, "nova@pokusaji.rs", PASSWORD).getStatus()).isEqualTo(204);
	}
}
