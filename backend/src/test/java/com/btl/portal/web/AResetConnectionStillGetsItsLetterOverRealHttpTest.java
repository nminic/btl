package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.mail.Postman;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import javax.sql.DataSource;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/**
 * A BROWSER THAT RESETS THE CONNECTION BEFORE THE ANSWER STILL HAS ITS LETTER SENT (finding S1 of the review of PR 1032).
 * The answer goes before the letter ({@link AnsweredBeforeTheLetter}), so writing it is what fails here, and only a real
 * socket can fail that way. Each request waits behind the account row this class holds, the connection is reset while it
 * waits, and then the row is let go.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class AResetConnectionStillGetsItsLetterOverRealHttpTest {

	private static final String ADDRESS = "prekinuta-veza@primer.rs";

	private static final String PASSWORD = "trcim.kroz.sumu.2027";

	private static final String NEW_PASSWORD = "druga.staza.kroz.sumu.2028";

	@LocalServerPort
	private int port;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	@BeforeEach
	void aMember() {
		forget();
		doNothing().when(postman).send(any(Said.class), anyString());
		long him = db.sql("insert into competitor (first_name, last_name, gender, birth_date, place_id, first_season,"
				+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size, health_statement_at)"
				+ " values ('Probni', 'Probic', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
				+ " '7e00000000000001', '', false, 'none', 'Veza', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, password_hash, email_confirmed_at, competitor_id)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = 'competitor'), ?, now(), ?)")
				.params(ADDRESS, new StoredPassword().of(PASSWORD), him).update();
	}

	@AfterEach
	void forget() {
		db.sql("delete from account where email = ?").param(ADDRESS).update();
		db.sql("delete from competitor where referral_code = '7e00000000000001'").update();
	}

	private void sendAndReset(String path, String body) throws Exception {
		String session = ASessionOfACase.openFor(db, ADDRESS, clock.instant()).secret();

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select id from account where email = ? for update").param(ADDRESS).query(Long.class).single();

			try (Socket browser = new Socket("localhost", port)) {
				byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
				browser.getOutputStream().write(("PUT " + path + " HTTP/1.1\r\nHost: localhost\r\n"
						+ "Content-Type: application/json\r\nContent-Length: " + bytes.length + "\r\n"
						+ "Cookie: XSRF-TOKEN=a; " + SessionCookie.NAME + "=" + session + "\r\nX-XSRF-TOKEN: a\r\n\r\n")
						.getBytes(StandardCharsets.US_ASCII));
				browser.getOutputStream().write(bytes);
				browser.getOutputStream().flush();
				holding.untilBehind(1, List.of(new CompletableFuture<>()));
				/* A close that lingers for no time is a reset and not an end of the stream. */
				browser.setSoLinger(true, 0);
			}

			/* The reset has to have arrived before the server writes, and nothing says when it has. */
			Thread.sleep(500);
			holding.commit();
		}
	}

	private void theLetterWentAndTheAnswerDidNot(CapturedOutput output) throws IOException {
		verify(postman, timeout(15_000)).send(any(Said.class), anyString());
		assertThat(output.getOut()).as("the case reset nothing if the answer was written")
				.contains("the answer did not reach the browser");
	}

	@Test
	void theNoticeOfAChangedPasswordGoesAllTheSame(CapturedOutput output) throws Exception {
		sendAndReset("/api/me/password", "{\"oldPassword\": \"" + PASSWORD + "\", \"password\": \"" + NEW_PASSWORD
				+ "\", \"passwordRepeat\": \"" + NEW_PASSWORD + "\"}");

		theLetterWentAndTheAnswerDidNot(output);
	}

	@Test
	void theLinkToANewAddressGoesAllTheSame(CapturedOutput output) throws Exception {
		sendAndReset("/api/me/email", "{\"email\": \"posle-prekida@primer.rs\", \"password\": \"" + PASSWORD + "\"}");

		theLetterWentAndTheAnswerDidNot(output);
	}
}
