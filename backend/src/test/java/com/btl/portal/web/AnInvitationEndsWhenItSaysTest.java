package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatANoticeSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE LETTER THAT INVITES A MEMBER SAYS THE MOMENT ITS LINK ENDS, AND THE LINK'S ROW ENDS THEN.
 *
 * <p>The owner, 20.11.2026, of the letter that confirms an address: „Ispravi tekst da kaže tačan rok". Until
 * 21.12.2026 the entry an invitation belongs to was deleted fourteen days after it was written, and the link ended
 * then if that came first; „Ni upis preko pozivnice … se više ne briše sam” (owner, 19.12.2026), carried out with
 * phase 4 of the screen Takmičari, so every invitation ends seven days after it is sent.
 *
 * <p><b>THE DAY OF WRITING AND THE DAY OF SENDING ARE NINE DAYS APART IN EVERY CASE</b>, so the old rule (the
 * fourteenth day from the writing, five days from the sending) and the new one are two different instants, and each
 * kind of account the old sweep told apart (no number and no payment, a number, a payment) is a case of its own:
 * the fourteen days came back for the first kind alone.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class AnInvitationEndsWhenItSaysTest {

	/** The sending: now, and the clock is fixed on it so that the rows and the cases name the same instant. */
	private static final Instant SENT = Instant.now().truncatedTo(ChronoUnit.SECONDS);

	private static final Instant NINE_DAYS_BEFORE = SENT.minus(Duration.ofDays(9));

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock aClockFixedOnTheSending() {
			return Clock.fixed(SENT, ZoneOffset.UTC);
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

	private String session;

	private int sequence;

	@BeforeEach
	void aModeratorOverTheMembers() {
		doNothing().when(postman).send(any(Said.class), anyString());

		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at,"
						+ " password_hash) values ('Mira', 'Clanovic', 'rok-pozivnice-moderator@primer.rs',"
						+ " (select id from role where code = 'moderator'), now(),"
						+ " '{bcrypt}$2a$10$abcdefghijklmnopqrstuv')")
				.update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = 'rok-pozivnice-moderator@primer.rs'),"
						+ " 'entity:members')")
				.update();

		SecretToken cookie = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = 'rok-pozivnice-moderator@primer.rs'),"
						+ " ?, ?, ?, ?)")
				.params(cookie.hash(), Timestamp.from(SENT.minus(Duration.ofDays(1))), Timestamp.from(SENT),
						Timestamp.from(SENT.plus(SessionLife.LASTS)))
				.update();
		session = cookie.secret();
	}

	/** A member, with the number or the payment the case gives him, and an account with no password. */
	private long anAccountWritten(String number, boolean withAPayment, Instant writtenAt) {
		int one = ++sequence;
		long member = db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season, referral_code, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Bez', 'Lozinke', 'F', date '1993-09-09',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, "0011aabbcc00" + (1000 + one))
				.query(Long.class).single();
		long account = db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values ('Bez', 'Lozinke', ?, (select id from role where code = 'competitor'), ?)"
						+ " returning id")
				.params("rok-pozivnice-" + one + "@primer.rs", member).query(Long.class).single();

		db.sql("update account set created_at = ? where id = ?")
				.params(writtenAt == null ? null : Timestamp.from(writtenAt), account).update();

		if (withAPayment) {
			db.sql("insert into payment (competitor_id, season, reference, price_row_id, amount, currency,"
							+ " fee, method, state, recorded_at, recorded_by, recorded_by_name, received)"
							+ " values (?, 2028, null, (select id from price_row order by sort_order limit 1),"
							+ " 35.00, 'EUR', 3.00, 'paypal', 'awaited', null, null, null, null)")
					.param(member).update();
		}

		return account;
	}

	private Instant theRowEnds(long account) {
		return db.sql("select expires_at from password_reset_token where account_id = ?")
				.param(account).query(Timestamp.class).single().toInstant();
	}

	/**
	 * THE ROW IS WRITTEN WHERE THE MOMENT IS WORKED OUT, and every kind of account gets the full seven days from the
	 * sending, the one the old sweep would have deleted (no number and no payment) as much as the ones it kept.
	 */
	@ParameterizedTest(name = "{0}")
	@MethodSource("theKindsOfAccount")
	void everyKindOfAccountIsInvitedForSevenDaysFromTheSending(String kind, String number, boolean payment) {
		long account = anAccountWritten(number, payment, NINE_DAYS_BEFORE);
		SecretToken invitation = SecretToken.fresh();

		Instant returned = AnInvitationOfAMember.mint(db, clock, account, invitation);

		assertThat(returned).as("what the letter is handed").isEqualTo(SENT.plus(Duration.ofDays(7)));
		assertThat(theRowEnds(account)).as("what the row ends").isEqualTo(SENT.plus(Duration.ofDays(7)));
	}

	/**
	 * AN ACCOUNT NOBODY RECORDED THE WRITING OF (it stood before V72) is seven days from the sending too.
	 */
	@Test
	void anAccountWithNoRecordedWritingIsSevenDaysFromTheSending() {
		long account = anAccountWritten(null, false, null);

		assertThat(AnInvitationOfAMember.mint(db, clock, account, SecretToken.fresh()))
				.isEqualTo(SENT.plus(Duration.ofDays(7)));
		assertThat(theRowEnds(account)).isEqualTo(SENT.plus(Duration.ofDays(7)));
	}

	static Stream<org.junit.jupiter.params.provider.Arguments> theKindsOfAccount() {
		return Stream.of(
				org.junit.jupiter.params.provider.Arguments.of("no number and no payment", null, false),
				org.junit.jupiter.params.provider.Arguments.of("a number and no payment", "009001", false),
				org.junit.jupiter.params.provider.Arguments.of("a payment and no number", null, true));
	}

	/**
	 * THE ADMINISTRATION CORRECTS THE ADDRESS OF A MEMBER WITH NO PASSWORD, nine days after he was written:
	 * the letter and the row say seven days from the sending.
	 */
	@Test
	void aCorrectedAddressIsSentAnInvitationWhoseLetterSaysTheMomentTheRowEnds() throws Exception {
		long account = anAccountWritten("009002", false, NINE_DAYS_BEFORE);

		assertThat(http.perform(put("/api/members/009002/data").with(csrf())
								.contentType(MediaType.APPLICATION_JSON)
								.content("{\"email\": \"rok-ispravljena@primer.rs\"}")
								.cookie(new Cookie(SessionCookie.NAME, session)))
						.andReturn().getResponse().getStatus())
				.isEqualTo(200);

		assertTheLetterSaysTheMomentTheRowEnds(account, "rok-ispravljena@primer.rs");
	}

	/**
	 * A MEMBER WITH NO NUMBER AND NO PAYMENT, ENTERED NINE DAYS BEFORE THE ADMINISTRATION CORRECTS HIS ADDRESS:
	 * the old sweep would have deleted him and his link ended fourteen days after the entry (five from the
	 * sending); now it is seven days from the sending, in the row and in the letter. The account's {@code created_at} and the clock of the test are both
	 * {@code SENT} less nine days and {@code SENT}, so the day of writing and the day of sending are two
	 * different instants.
	 */
	@Test
	void aMemberWithNoNumberCorrectedNineDaysAfterHisEntryIsInvitedForSevenDaysFromTheSending() throws Exception {
		long account = anAccountWritten(null, false, NINE_DAYS_BEFORE);
		long member = db.sql("select competitor_id from account where id = ?").param(account)
				.query(Long.class).single();

		assertThat(http.perform(put("/api/members/unnumbered/" + member + "/data").with(csrf())
								.contentType(MediaType.APPLICATION_JSON)
								.content("{\"email\": \"rok-bez-broja@primer.rs\"}")
								.cookie(new Cookie(SessionCookie.NAME, session)))
						.andReturn().getResponse().getStatus())
				.isEqualTo(200);

		Instant theFourteenthDay = NINE_DAYS_BEFORE.plus(Duration.ofDays(14));
		Instant sevenDaysOn = SENT.plus(Duration.ofDays(7));
		ArgumentCaptor<Said> letter = ArgumentCaptor.forClass(Said.class);

		verify(postman, times(1)).send(letter.capture(), org.mockito.ArgumentMatchers.eq("rok-bez-broja@primer.rs"));
		assertThat(theRowEnds(account)).as("seven days from the sending, not fourteen from the writing")
				.isEqualTo(sevenDaysOn).isNotEqualTo(theFourteenthDay);
		assertThat(letter.getValue().body())
				.contains("Link važi do " + WhatANoticeSays.moment(sevenDaysOn, MailLanguage.SERBIAN)
						+ " i može da se upotrebi jednom.")
				.doesNotContain("briše");
		assertThat(theInvitationsRemembered(account)).as("the correction's invitation is remembered").containsExactly(SENT);
	}

	/** THE ADMINISTRATION SENDS A NEW INVITATION from the member's row, nine days after he was written. */
	@Test
	void aNewInvitationFromTheAdministrationSaysTheMomentTheRowEnds() throws Exception {
		long account = anAccountWritten("009003", false, NINE_DAYS_BEFORE);

		assertThat(http.perform(post("/api/members/009003/invitation").with(csrf())
								.cookie(new Cookie(SessionCookie.NAME, session)))
						.andReturn().getResponse().getStatus())
				.isEqualTo(200);

		assertTheLetterSaysTheMomentTheRowEnds(account, "rok-pozivnice-" + sequence + "@primer.rs");
	}

	private void assertTheLetterSaysTheMomentTheRowEnds(long account, String to) {
		ArgumentCaptor<Said> letter = ArgumentCaptor.forClass(Said.class);

		verify(postman, times(1)).send(letter.capture(), org.mockito.ArgumentMatchers.eq(to));
		assertThat(theRowEnds(account))
				.as("seven days from the sending, and not from the writing")
				.isEqualTo(SENT.plus(Duration.ofDays(7)));
		assertThat(letter.getValue().body())
				.contains("Link važi do " + WhatANoticeSays.moment(theRowEnds(account), MailLanguage.SERBIAN)
						+ " i može da se upotrebi jednom.")
				.doesNotContain("Link važi sedam dana");
		assertThat(theInvitationsRemembered(account))
				.as("„Poslednje slanje je svako slanje tog pisma, ko god ga je pokrenuo” (owner, 21.12.2026)")
				.containsExactly(SENT);
	}

	/** When each invitation to this account went, by V128, and nothing of another kind. */
	private java.util.List<Instant> theInvitationsRemembered(long account) {
		return db.sql("select sent_at from letter_sent where account_id = ? and kind = 'invitation' order by id")
				.param(account).query(Timestamp.class).list().stream().map(Timestamp::toInstant).toList();
	}
}
