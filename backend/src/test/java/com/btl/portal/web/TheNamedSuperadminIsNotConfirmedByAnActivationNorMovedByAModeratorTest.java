package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE NAMED SUPERADMIN IS NEVER MADE BY AN ADMINISTRATOR'S ACT (review of PR 932, round 2; my reasoning derived
 * from PDL 23.10.2026, „put do lažnog superadmina", and 20.12.2026, „njihovu adresu menja samo vlasnik naloga").
 *
 * <p>The superadmin is the account at an address the settings name that has confirmed it, and his row keeps the role
 * {@code competitor}. Two roads that this branch added would make or move one: an activation confirms the address of
 * the member it activates ({@link AnActivationConfirmsTheAddress}), and a moderator corrects a confirmed address of an
 * activated member. <b>The axes:</b> the named address and an ordinary one, each activated and each corrected; a
 * named account that holds a member number and a confirmed address (the superadmin as he really is); the letter and
 * the session of the account at the named address, so a confirmation that slipped through shows as a right held, not
 * as a column.
 */
@SpringBootTest(properties = "btl.superadmin.email=named-by-the-settings@primer.rs")
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, TheNamedSuperadminIsNotConfirmedByAnActivationNorMovedByAModeratorTest.TheClockThisFileUses.class})
class TheNamedSuperadminIsNotConfirmedByAnActivationNorMovedByAModeratorTest {

	/** 2028 on sale. */
	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	/** Distinct from every other fixture's, on purpose: these rows are committed. */
	private static final String MODERATOR = "pismo-pri-aktiviranju@primer.rs";

	private static final String UNCONFIRMED = "nepotvrdjen-pismo@primer.rs";

	private static final String CONFIRMED = "potvrdjen-pismo@primer.rs";

	private static final String UNNUMBERED = "named-by-the-settings@primer.rs";

	private static final String HIS_NUMBER = "000981";

	private static final String THE_OTHERS_NUMBER = "000982";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock aClockAfterTheFifteenth() {
			return Clock.fixed(AFTER_THE_FIFTEENTH, ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	private String cookie;

	private long moderator;

	private long him;

	private long theOther;

	private long unnumbered;

	@BeforeEach
	void aModeratorAndThreeMembers() {
		doNothing().when(postman).send(any(Said.class), anyString());

		moderator = account(MODERATOR, "moderator", null, true);
		db.sql("insert into account_admin_right (account_id, right_code) values (?, 'entity:members')")
				.param(moderator).update();

		SecretToken session = SecretToken.fresh();
		Instant now = clock.instant();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values (?, ?, ?, ?, ?)")
				.params(moderator, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		cookie = session.secret();

		theOther = competitor(THE_OTHERS_NUMBER, "0011aabbccdd0982");
		account(CONFIRMED, "competitor", theOther, true);
		him = competitor(HIS_NUMBER, "0011aabbccdd0981");
		account(UNCONFIRMED, "competitor", him, false);
		unnumbered = competitor(null, "0011aabbccdd0983");
		account(UNNUMBERED, "competitor", unnumbered, false);
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		for (long member : List.of(him, theOther, unnumbered)) {
			db.sql("delete from message where to_id = ?").param(member).update();
			db.sql("delete from membership_change where competitor_id = ?").param(member).update();
			db.sql("delete from membership where competitor_id = ?").param(member).update();
			db.sql("delete from payment where competitor_id = ?").param(member).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(member).update();
			db.sql("delete from email_verification_token where account_id in"
					+ " (select id from account where competitor_id = ?)").param(member).update();
			db.sql("delete from account where competitor_id = ?").param(member).update();
			db.sql("delete from competitor where id = ?").param(member).update();
		}

		db.sql("delete from account_session where account_id = ?").param(moderator).update();
		db.sql("delete from account_admin_right where account_id = ?").param(moderator).update();
		db.sql("delete from account where id = ?").param(moderator).update();
	}

	private long competitor(String number, String code) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio,"
						+ " profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values (?, 'Probni', 'Pismic', 'M', date '1990-05-15',"
						+ " (select id from place where rank = 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(number, code).query(Long.class).single();
	}

	private long account(String email, String role, Long competitor, boolean confirmed) {
		return db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, email_confirmed_at,"
						+ " password_hash) values ('Probni', 'Pismic', ?, (select id from role where code = ?), ?, ?,"
						+ " '{bcrypt}$2a$10$notarealhashnotarealhashnotarealhashnotarealhashnotarea') returning id")
				.params(email, role, competitor,
						confirmed ? Timestamp.from(Instant.parse("2026-09-02T10:00:00Z")) : null)
				.query(Long.class).single();
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asks, String json) throws Exception {
		return http.perform(asks.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
						.contentType(MediaType.APPLICATION_JSON).content(json))
				.andReturn().getResponse();
	}

	/** Every letter the postman was handed, as „to subject”. */
	private List<String> letters() {
		ArgumentCaptor<Said> said = ArgumentCaptor.forClass(Said.class);
		ArgumentCaptor<String> to = ArgumentCaptor.forClass(String.class);

		verify(postman, org.mockito.Mockito.atLeast(0)).send(said.capture(), to.capture());

		return java.util.stream.IntStream.range(0, to.getAllValues().size())
				.mapToObj(at -> to.getAllValues().get(at) + " " + said.getAllValues().get(at).subject())
				.toList();
	}

	private int moderatorsStatus(SecretToken session) throws Exception {
		return http.perform(get("/api/moderators").cookie(new Cookie(SessionCookie.NAME, session.secret())))
				.andReturn().getResponse().getStatus();
	}

	private SecretToken sessionOf(long account) {
		SecretToken session = SecretToken.fresh();
		Instant now = clock.instant();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values (?, ?, ?, ?, ?)")
				.params(account, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session;
	}

	@Test
	void anActivationLeavesTheNamedAddressUnconfirmedAndSendsItNoLetterWhileItConfirmsAnOrdinaryOne() throws Exception {
		long named = db.sql("select id from account where competitor_id = ?").param(unnumbered).query(Long.class).single();
		SecretToken session = sessionOf(named);

		MockHttpServletResponse freed = sent(post("/api/memberships"),
				"{\"competitorId\": " + unnumbered + ", \"ground\": \"feeExempt\"}");
		MockHttpServletResponse ordinary = sent(post("/api/memberships"),
				"{\"competitorId\": " + him + ", \"ground\": \"feeExempt\"}");

		assertThat(freed.getStatus()).as("the exemption is written all the same").isEqualTo(201);
		assertThat(ordinary.getStatus()).isEqualTo(201);
		assertThat(db.sql("select email_confirmed_at is not null from account where competitor_id = ?")
				.param(unnumbered).query(Boolean.class).single())
				.as("the named address stays unconfirmed").isFalse();
		assertThat(db.sql("select count(*) from membership where competitor_id = ?").param(unnumbered)
				.query(Long.class).single()).as("and the season is written").isEqualTo(1L);
		assertThat(moderatorsStatus(session)).as("so the account holds no right").isNotEqualTo(200);
		assertThat(db.sql("select email_confirmed_at is not null from account where competitor_id = ?")
				.param(him).query(Boolean.class).single()).as("control: an ordinary address is confirmed").isTrue();
		assertThat(letters()).as("the letter goes to the ordinary one and to nobody at the named one")
				.hasSize(1).allMatch(one -> one.startsWith(UNCONFIRMED + " "));
	}

	@Test
	void aModeratorCannotMoveTheConfirmedAddressOfTheNamedSuperadminWhoseRowIsACompetitorWithANumber()
			throws Exception {
		db.sql("update competitor set member_number = '000984' where id = ?").param(unnumbered).update();
		db.sql("update account set email_confirmed_at = timestamptz '2026-09-02 10:00:00+00' where competitor_id = ?")
				.param(unnumbered).update();

		MockHttpServletResponse moved = sent(put("/api/members/000984/data"), "{\"email\": \"the-takers-own@primer.rs\"}");
		MockHttpServletResponse ordinary = sent(put("/api/members/" + THE_OTHERS_NUMBER + "/data"),
				"{\"email\": \"the-others-new@primer.rs\"}");

		assertThat(moved.getStatus()).as(moved.getContentAsString()).isEqualTo(409);
		assertThat(db.sql("select email from account where competitor_id = ?").param(unnumbered)
				.query(String.class).single()).isEqualTo(UNNUMBERED);
		assertThat(ordinary.getStatus()).as("control: a member's own confirmed address moves, "
				+ ordinary.getContentAsString()).isEqualTo(200);
		assertThat(db.sql("select email from account where competitor_id = ?").param(theOther)
				.query(String.class).single()).isEqualTo("the-others-new@primer.rs");
	}
}
