package com.btl.portal.web;

import org.springframework.mail.MailSendException;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mockingDetails;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * „PISMO POSLE PRVE POTVRDE (ODLUKA OD 24.10.2026) ODLAZI PRI AKTIVIRANJU KAD ADRESA PRE TOGA NIJE BILA POTVRĐENA, DA
 * NIJEDAN ČLAN NE OSTANE BEZ NJEGA” (owner, 19.12.2026), and it goes once.
 *
 * <p><b>Real commits, and no transaction around the case</b>, because the letter is sent after the activation's
 * transaction has committed ({@link AnActivationConfirmsTheAddress}): inside a case's own transaction, which is rolled
 * back, it would never be sent and every case here would measure nothing. So the rows are written for real and taken
 * away after each case, the shape of {@code FreeingTwiceAtOneInstantTest}; the numbers and the addresses are
 * nobody else's.
 *
 * <p><b>The axes.</b> A member whose address is unconfirmed is activated on a payment and is sent the letter; the
 * same member's season is then written again by a change of basis (a second activation, in one transaction that
 * deletes the row and writes it again) and his link to confirm is spent, and neither sends a second one. A member whose
 * address he confirmed himself is activated beside him and is sent nothing. A registration with no number is freed of
 * the fee through the other road ({@code GrantingASeason}) and is sent its letter. The postman's every letter is read,
 * so one sent to the wrong address, or twice, shows.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, AnActivationSendsTheLetterOfAFirstConfirmationTest.TheClockThisFileUses.class})
class AnActivationSendsTheLetterOfAFirstConfirmationTest {

	/** 2028 on sale. */
	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	/** Distinct from every other fixture's, on purpose: these rows are committed. */
	private static final String MODERATOR = "pismo-pri-aktiviranju@primer.rs";

	private static final String UNCONFIRMED = "nepotvrdjen-pismo@primer.rs";

	private static final String CONFIRMED = "potvrdjen-pismo@primer.rs";

	private static final String UNNUMBERED = "bez-broja-pismo@primer.rs";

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

	@MockitoSpyBean
	private MembershipInvoice invoice;

	@Autowired
	private AnActivationConfirmsTheAddress confirming;

	@Autowired
	private PlatformTransactionManager transactions;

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

	private static String aPaymentOf(long member) {
		return "{\"competitorId\": " + member + ", \"received\": 38, \"useTheBalance\": true, \"method\": \"paypal\"}";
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

	/** The words of every letter the postman was handed. */
	private List<String> bodies() {
		ArgumentCaptor<Said> said = ArgumentCaptor.forClass(Said.class);

		verify(postman, org.mockito.Mockito.atLeast(0)).send(said.capture(), anyString());

		return said.getAllValues().stream().map(Said::body).toList();
	}

	/**
	 * THE LETTER AN ACTIVATION SENDS BEGINS WITH A WELCOME AND NOT WITH A THANKS FOR A CONFIRMED ADDRESS (owner,
	 * 20.12.2026, chosen with my recommendation: „Kad aktiviranje potvrdi adresu, prva rečenica pisma dobrodošlice glasi
	 * „Dobrodošao u Balkansku trkačku ligu, drago nam je što si sa nama.”... ostatak pisma ostaje isti”): nobody confirmed
	 * anything, so nobody is thanked for it. Asked of both roads an activation sends it by.
	 */
	@Test
	void theLetterAnActivationSendsBeginsWithTheWelcomeAndNotWithTheThanksForAConfirmation() throws Exception {
		assertThat(sent(post("/api/payments"), aPaymentOf(him)).getStatus()).isEqualTo(201);
		assertThat(sent(post("/api/memberships"), "{\"competitorId\": " + unnumbered + ", \"ground\": \"feeExempt\"}")
				.getStatus()).isEqualTo(201);

		assertThat(bodies()).hasSize(2).allSatisfy(body -> assertThat(body)
				.startsWith("Dobrodošao u Balkansku trkačku ligu, drago nam je što si sa nama.\n\n")
				.doesNotContain("Hvala što si potvrdio").doesNotContain("potvrdio svoju adresu"));
	}

	@Test
	void theFirstActivationOfAnUnconfirmedAddressSendsTheLetterOnceAndNothingElseSendsItAgain() throws Exception {
		MockHttpServletResponse paid = sent(post("/api/payments"), aPaymentOf(him));
		MockHttpServletResponse paidBeside = sent(post("/api/payments"), aPaymentOf(theOther));

		assertThat(paid.getStatus()).as(paid.getContentAsString()).isEqualTo(201);
		assertThat(paidBeside.getStatus()).as(paidBeside.getContentAsString()).isEqualTo(201);
		assertThat(letters()).containsExactly(UNCONFIRMED + " Član si lige za 2028. godinu");

		/* A SECOND ACTIVATION OF THE SAME SEASON: the change of basis deletes the row and writes it again. */
		assertThat(sent(put("/api/members/" + HIS_NUMBER + "/membership"),
				"{\"from\": \"payment\", \"to\": \"feeExempt\"}").getStatus()).isEqualTo(200);

		/* AND HIS LINK TO CONFIRM, SPENT AFTER THE ACTIVATION, confirms nothing new and sends nothing. */
		SecretToken link = SecretToken.fresh();
		long hisAccount = db.sql("select id from account where competitor_id = ?").param(him).query(Long.class).single();

		TheMomentAConfirmationLinkEnds.write(db, clock, hisAccount, link);

		assertThat(http.perform(post("/api/email-confirmation").with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"token\": \"" + link.secret() + "\"}")).andReturn().getResponse().getStatus()).isEqualTo(204);

		assertThat(letters()).as("the letter went twice, or to somebody who confirmed his address himself")
				.containsExactly(UNCONFIRMED + " Član si lige za 2028. godinu");
	}

	/**
	 * NOTHING HOLDS HIS ACCOUNT WHILE THE RELAY IS WAITED FOR (review of PR 989, N4): his sign-in takes it {@code for
	 * update}, and waited for the post as long as the letter stood inside the transaction that wrote it.
	 */
	@Test
	void theAccountIsFreeWhileTheLetterIsWithTheRelay() throws Exception {
		long hisAccount = db.sql("select id from account where competitor_id = ?").param(unnumbered).query(Long.class)
				.single();
		List<String> takenByAnother = new ArrayList<>();
		ExecutorService another = Executors.newSingleThreadExecutor();

		try {
			doAnswer(sending -> {
				takenByAnother.add(another.submit(() -> db.sql("select id from account where id = ? for update skip locked")
						.param(hisAccount).query(Long.class).list().toString()).get(30, TimeUnit.SECONDS));

				return null;
			}).when(postman).send(any(Said.class), anyString());

			assertThat(sent(post("/api/memberships"), "{\"competitorId\": " + unnumbered
					+ ", \"ground\": \"feeExempt\"}").getStatus()).isEqualTo(201);
		} finally {
			another.shutdownNow();
		}

		assertThat(takenByAnother).as("the account is held while the letter is with the relay")
				.containsExactly("[" + hisAccount + "]");
	}

	/**
	 * A fault that is not the post's, in writing the letter or in handing it over, fails nothing (review of PR 992),
	 * and is written to the log, which is the only place it is then seen (review of PR 996, N3).
	 */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aFaultInTheLetterThatIsNotThePostsDoesNotFailTheActivation(boolean inWritingIt) throws Exception {
		if (inWritingIt) {
			doThrow(new IllegalStateException("not the post")).when(invoice).forMember(anyLong());
		} else {
			doThrow(new IllegalStateException("not the post")).when(postman).send(any(Said.class), anyString());
		}

		Logger speaking = (Logger) LoggerFactory.getLogger(TheLetterAfterTheAddress.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();

		heard.start();
		speaking.addAppender(heard);

		try {
			assertThat(sent(post("/api/memberships"), "{\"competitorId\": " + unnumbered
					+ ", \"ground\": \"feeExempt\"}").getStatus()).isEqualTo(201);
		} finally {
			speaking.detachAppender(heard);
			heard.stop();
		}

		assertThat(heard.list).singleElement().satisfies(line -> {
			assertThat(line.getLevel()).isEqualTo(Level.WARN);
			assertThat(line.getFormattedMessage()).contains("did not go out");
			assertThat(line.getThrowableProxy().getMessage()).isEqualTo("not the post");
		});
	}

	/** A relay that does not take the letter fails nothing either, and the log names the kind of it and not the address. */
	@Test
	void aRelayThatDoesNotTakeTheLetterIsLoggedByItsKindAlone() throws Exception {
		doThrow(new MailSendException("Illegal address somebody@primer.rs")).when(postman).send(any(Said.class), anyString());

		Logger speaking = (Logger) LoggerFactory.getLogger(TheLetterAfterTheAddress.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();

		heard.start();
		speaking.addAppender(heard);

		try {
			assertThat(sent(post("/api/memberships"), "{\"competitorId\": " + unnumbered
					+ ", \"ground\": \"feeExempt\"}").getStatus()).isEqualTo(201);
		} finally {
			speaking.detachAppender(heard);
			heard.stop();
		}

		assertThat(heard.list).singleElement().satisfies(line -> {
			assertThat(line.getFormattedMessage()).contains("did not go out", "(MailSendException after MailSendException)")
					.doesNotContain("somebody@primer.rs");
			assertThat(line.getThrowableProxy()).isNull();
		});
	}

	@Test
	void anActivationThatIsRolledBackSendsNothing() {
		confirming.withItsLetters(new TransactionTemplate(transactions), activation -> {
			confirming.of(unnumbered);
			activation.setRollbackOnly();

			return null;
		});

		/* By either of the postman's two doors: a letter with a slip goes through the second. */
		assertThat(mockingDetails(postman).getInvocations()).isEmpty();
	}

	/** A booking refused at its last step goes back to its savepoint, and the refusal is committed ({@code PaymentApi.booked}). */
	@Test
	void anActivationTakenBackToItsSavepointSendsNothing() {
		confirming.withItsLetters(new TransactionTemplate(transactions), activation -> {
			db.sql("savepoint before").update();
			confirming.of(unnumbered);

			return db.sql("rollback to savepoint before").update();
		});

		assertThat(mockingDetails(postman).getInvocations()).isEmpty();
	}

	/**
	 * A road that opens its transaction by itself is refused before it confirms anything, whether or not the same thread
	 * has activated somebody before: the address would be confirmed and nobody would send the letter.
	 */
	@Test
	void anActivationWhoseLetterNobodyWouldSendIsRefused() {
		TransactionTemplate byItself = new TransactionTemplate(transactions);

		confirming.withItsLetters(byItself, activation -> null);

		assertThatThrownBy(() -> byItself.executeWithoutResult(activation -> confirming.of(unnumbered)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("withItsLetters");
		assertThat(db.sql("select email_confirmed_at is null from account where competitor_id = ?").param(unnumbered)
				.query(Boolean.class).single()).isTrue();
	}

	/** Inside a wider transaction the commit comes when the sending is over, so it says so instead of losing the letter. */
	@Test
	void anActivationInsideAWiderTransactionIsNotSilentAboutItsLetter() {
		TransactionTemplate wider = new TransactionTemplate(transactions);

		assertThatThrownBy(() -> wider.executeWithoutResult(outer -> confirming.withItsLetters(wider, activation -> {
			confirming.of(unnumbered);

			return null;
		}))).isInstanceOf(IllegalStateException.class).hasMessageContaining("wider transaction");
		assertThat(mockingDetails(postman).getInvocations()).isEmpty();
	}

	/** What fails after the commit does not take the letter of what is committed with it. */
	@Test
	void aFaultAfterTheCommitDoesNotKeepTheLetterBack() {
		assertThatThrownBy(() -> confirming.withItsLetters(new TransactionTemplate(transactions), activation -> {
			confirming.of(unnumbered);
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {

				@Override
				public void afterCommit() {
					throw new IllegalStateException("after the commit");
				}
			});

			return null;
		})).hasMessage("after the commit");

		assertThat(mockingDetails(postman).getInvocations()).hasSize(1);
	}

	@Test
	void aRegistrationFreedOfTheFeeIsSentItsLetterThroughTheOtherRoad() throws Exception {
		MockHttpServletResponse freed = sent(post("/api/memberships"),
				"{\"competitorId\": " + unnumbered + ", \"ground\": \"feeExempt\"}");

		assertThat(freed.getStatus()).as(freed.getContentAsString()).isEqualTo(201);
		assertThat(letters()).containsExactly(UNNUMBERED + " Član si lige za 2028. godinu");
		assertThat(db.sql("select email_confirmed_at is not null from account where competitor_id = ?")
				.param(unnumbered).query(Boolean.class).single()).isTrue();
	}
}
