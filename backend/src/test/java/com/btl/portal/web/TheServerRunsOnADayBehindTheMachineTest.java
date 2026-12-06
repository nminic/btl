package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE SERVER PINNED TO A DAY BEHIND THE MACHINE'S STILL HANDS OUT ITS LINKS.
 *
 * <p>The first day the browser suite reads the portal as ({@code frontend/src/test/theDay.ts},
 * 2026-09-30) is behind the machine's, and {@code TheServerRunsOnThePinnedDayTest} pins a day ahead
 * of it, so this is the other side. A link to set a password is a row V18 holds to two of its own
 * moments ({@code expires_at > created_at}, {@code used_at >= created_at}); written with its end by
 * the server's clock and its beginning left to the database's {@code now()}, the row on a day
 * behind the machine's ends before it begins, and the database refuses it. Each case here writes
 * such a row through the road the portal takes and asks that it was written.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = {"btl.clock.pinned=" + TheServerRunsOnADayBehindTheMachineTest.PINNED,
		/* Off the league's domain, where a pinned clock is let start (WhatTimeItIs, ADL 06.12.2026). */
		"btl.portal.address=https://probni-portal.primer.rs"})
@Transactional
class TheServerRunsOnADayBehindTheMachineTest {

	static final String PINNED = "2001-06-15T10:00:00+02:00";

	private static final String MEMBER = "dan-iza-masine@primer.rs";

	private static final String SUPERADMIN = "dan-iza-masine-superadmin@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@MockitoBean
	private Postman postman;

	@BeforeEach
	void twoAccounts() {
		for (String[] one : new String[][] {{MEMBER, "competitor"}, {SUPERADMIN, "superadmin"}}) {
			db.sql("insert into account (first_name, last_name, email, role_id, password_hash,"
							+ " email_confirmed_at, created_at) values ('Probni', 'Probic', ?,"
							+ " (select id from role where code = ?), ?, ?, ?)")
					.params(one[0], one[1], new StoredPassword().of("dvanaest1234sasvim"),
							Timestamp.from(clock.instant()), Timestamp.from(clock.instant()))
					.update();
		}
	}

	private long idOf(String email) {
		return db.sql("select id from account where email = ?").param(email).query(Long.class).single();
	}

	private Instant createdAtOfTheLinkOf(String email) {
		return db.sql("select created_at from password_reset_token where account_id = ?")
				.param(idOf(email)).query(Timestamp.class).single().toInstant();
	}

	@Test
	void theDayIsYearsBehindTheMachines() {
		assertThat(Duration.between(clock.instant(), Instant.now()))
				.as("the pinned day is no longer years behind the machine's, so these cases no longer put"
						+ " the two clocks on opposite sides of a link: move PINNED further back")
				.isGreaterThan(Duration.ofDays(365));
	}

	@Test
	void aLinkAskedForIsWrittenWithBothItsMomentsByThePinnedDay() throws Exception {
		Instant before = clock.instant();

		assertThat(http.perform(post("/api/password-reset/request").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"" + MEMBER + "\"}"))
				.andReturn().getResponse().getStatus()).isEqualTo(204);

		assertThat(createdAtOfTheLinkOf(MEMBER)).isBetween(before, clock.instant());
	}

	@Test
	void aModeratorIsInvitedOnADayBehindTheMachines() throws Exception {
		SecretToken superadmin = ASessionOfACase.openFor(db, SUPERADMIN, clock.instant());
		String invited = "pozvan-iza-masine@primer.rs";

		assertThat(http.perform(post("/api/moderators").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, superadmin.secret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"firstName\":\"Pozvani\",\"lastName\":\"Moderator\",\"email\":\""
								+ invited + "\"}"))
				.andReturn().getResponse().getStatus()).isBetween(200, 299);
		assertThat(createdAtOfTheLinkOf(invited)).isBefore(clock.instant().plusSeconds(1));
	}

	@Test
	void anInvitationOfAMemberIsMintedOnADayBehindTheMachines() {
		Instant ends = AnInvitationOfAMember.mint(db, clock, idOf(MEMBER), SecretToken.fresh());

		assertThat(createdAtOfTheLinkOf(MEMBER)).isBefore(ends);
		assertThat(createdAtOfTheLinkOf(MEMBER)).isBefore(clock.instant().plusSeconds(1));
	}
}
