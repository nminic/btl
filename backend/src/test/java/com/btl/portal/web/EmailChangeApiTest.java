package com.btl.portal.web;

import java.util.Optional;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.sql.Timestamp;
import java.util.concurrent.atomic.AtomicReference;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatANoticeSays;
import com.btl.portal.domain.mail.WhatANoticeSays.Notice;
import com.btl.portal.domain.mail.WhatTheMessageSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailSendException;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A member moves the address he signs in with ({@link EmailChangeApi}): he asks with his password, the link goes to the new
 * address, and only opening it moves the account, tells the old address and ends every other session.
 *
 * <p>There are always TWO members with a waiting request, a password, two sessions and links of both other kinds, and he is
 * never the first of them, so „his” is never „the only one there is”.
 *
 * <p>Not {@code @Transactional}: the taken address is met by the index when the transaction of the route is over, and the
 * cases about two requests at once run on connections of their own.
 */
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = {"btl.portal.address=https://probni-portal.primer.rs",
		"btl.superadmin.email=imenovani@promena.rs"})
class EmailChangeApiTest {

	private static final String OTHER = "drugi@promena.rs";

	private static final String HE = "on@promena.rs";

	private static final String NEW = "novi@promena.rs";

	private static final String THE_NAMED_ONE = "imenovani@promena.rs";

	private static final String PASSWORD = "trcim.kroz.sumu.2027";

	private static final String ANOTHER_PASSWORD = "trcim.uz.reku.2028";

	private static final Pattern THE_SECRET = Pattern.compile("\\?token=([A-Za-z0-9_-]+)");

	/** The hash of the password is worked out once: it is the same password for everybody. */
	private static final String ITS_HASH = new StoredPassword().of(PASSWORD);

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	@MockitoSpyBean
	private AttemptsAtTheDoor door;

	@Autowired
	private EmailChangeRequestsExpire expiring;

	private int issued;

	private String asksFrom;

	private String hisOtherSession;

	private String anotherMansSession;

	@BeforeEach
	void twoMembersWhoseFeesStand() throws Exception {
		doNothing().when(postman).send(any(Said.class), anyString());
		nothingIsLeft();

		member(OTHER, "991801", true, "competitor");
		member(HE, "991802", true, "competitor");
		anotherMansSession = session(OTHER);
		hisOtherSession = session(HE);
		asksFrom = session(HE);

		for (String one : List.of(OTHER, HE)) {
			for (String links : List.of("email_verification_token", "password_reset_token")) {
				db.sql("insert into " + links + " (account_id, token_hash) values (?, ?)")
						.params(accountOf(one), SecretToken.fresh().hash()).update();
			}
		}

		MockHttpServletResponse his = ask(anotherMansSession, "drugi-novi@promena.rs", PASSWORD);
		assertThat(his.getStatus()).isEqualTo(204);
		anotherMansSession = newSecretOf(his);
		clearInvocations(postman);
	}

	@AfterEach
	void nothingIsLeft() {
		db.sql("delete from account where email ilike '%@promena.rs'").update();
		db.sql("delete from competitor where father_name = 'Promena'").update();
	}

	private void member(String email, String number, boolean paid, String role) {
		long id = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values (?, 'Probni', 'Probic', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, ?, '', false, 'none', 'Promena', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, String.format("7c%014x", ++issued)).query(Long.class).single();

		if (paid) {
			db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
							+ " values (?, ?, 'feeExempt', 'Probni Probic', timestamptz '2026-09-01 10:00:00+00')")
					.params(id, SeasonClock.seasonsAMemberIsActiveIn(ZonedDateTime.now(clock)).last()).update();
		}

		account(email, role, id);
	}

	private void account(String email, String role, Long member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash, email_confirmed_at)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = ?), ?, ?,"
						+ " timestamptz '2026-09-02 10:00:00+00')")
				.params(email, role, member, ITS_HASH).update();
	}

	private String session(String email) {
		return ASessionOfACase.openFor(db, email, clock.instant()).secret();
	}

	private long accountOf(String email) {
		return db.sql("select id from account where email = ?").param(email).query(Long.class).single();
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asks, String cookie, String body) throws Exception {
		if (cookie != null) {
			asks.cookie(new Cookie(SessionCookie.NAME, cookie));
		}

		return http.perform(asks.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
	}

	private MockHttpServletResponse ask(String cookie, String email, String password) throws Exception {
		return sent(put("/api/me/email"), cookie, "{\"email\": \"" + email + "\", \"password\": \"" + password + "\"}");
	}

	private MockHttpServletResponse open(String cookie, String secret) throws Exception {
		return sent(post("/api/email-change"), cookie, "{\"token\": \"" + secret + "\"}");
	}

	private record Letter(String to, Said said) {
	}

	/** Every letter sent since the case began, in order. */
	private List<Letter> letters() {
		ArgumentCaptor<Said> said = ArgumentCaptor.forClass(Said.class);
		ArgumentCaptor<String> to = ArgumentCaptor.forClass(String.class);
		verify(postman, atLeast(0)).send(said.capture(), to.capture());
		List<Letter> all = new ArrayList<>();

		for (int i = 0; i < to.getAllValues().size(); i++) {
			all.add(new Letter(to.getAllValues().get(i), said.getAllValues().get(i)));
		}

		return all;
	}

	private List<String> lettersWentTo() {
		return letters().stream().map(Letter::to).toList();
	}

	private static String secretIn(Said said) {
		Matcher found = THE_SECRET.matcher(said.body());
		assertThat(found.find()).as("a link in: %s", said.body()).isTrue();

		return found.group(1);
	}

	/** The secret the answer to an asking put in the cookie, which is the one the session goes by from then on. */
	private static String newSecretOf(MockHttpServletResponse answer) {
		Cookie handedBack = answer.getCookie(SessionCookie.NAME);
		assertThat(handedBack).as("the answer to an asking carries the new cookie").isNotNull();

		return handedBack.getValue();
	}

	/** He asks for {@link #NEW} from {@link #asksFrom}, which goes by its new secret after it, and this is the secret of the
	 *  letter that went out. */
	private String asked() throws Exception {
		MockHttpServletResponse answer = ask(asksFrom, NEW, PASSWORD);
		assertThat(answer.getStatus()).isEqualTo(204);
		asksFrom = newSecretOf(answer);

		return secretIn(letters().getLast().said());
	}

	private boolean isOpen(String session) {
		return db.sql("select count(*) from account_session where token_hash = ?").param(SecretToken.hashOf(session))
				.query(Long.class).single() == 1;
	}

	private long howMany(String table, String email) {
		return db.sql("select count(*) from " + table + " where account_id = (select id from account where email = ?)")
				.param(email).query(Long.class).single();
	}

	private String waiting(String email) {
		return db.sql("select new_email from email_change_token where account_id = (select id from account where email = ?)")
				.param(email).query(String.class).optional().orElse(null);
	}

	private void assertRefused(MockHttpServletResponse answer, int status, String reason) throws Exception {
		assertThat(answer.getStatus() + " " + answer.getContentAsString())
				.isEqualTo(status + " {\"reason\":\"" + reason + "\"}");
	}

	/** Nothing about him has moved: his address, his sessions, his links, and nobody was written to. */
	private void assertNothingMoved() {
		assertThat(howMany("account_session", HE)).as("his two sessions").isEqualTo(2);
		assertThat(howMany("email_verification_token", HE)).isOne();
		assertThat(howMany("password_reset_token", HE)).isOne();
	}

	@Test
	void askingSendsTheLinkToTheNewAddressAloneAndMovesNothing() throws Exception {
		MockHttpServletResponse answer = ask(asksFrom, "  NoVi@Promena.rs ", PASSWORD);
		assertThat(answer.getStatus()).isEqualTo(204);

		assertThat(lettersWentTo()).containsExactly(NEW);
		String secret = secretIn(letters().getFirst().said());
		assertThat(letters().getFirst().said()).isEqualTo(WhatTheMessageSays.about(Message.CONFIRM_THE_NEW_ADDRESS,
				MailLanguage.SERBIAN, new Portal("https://probni-portal.primer.rs"), secret));

		assertNothingMoved();
		/* THE COOKIE IT CAME ON IS DEAD AND THE ONE IT WAS ANSWERED WITH IS THE SESSION (ADL, owner, 30.10.2026, the shape of
		   a change of password): a copy made before the asking opens nothing. */
		String renewed = newSecretOf(answer);
		assertThat(renewed).isNotEqualTo(asksFrom);
		assertThat(isOpen(asksFrom)).as("the secret that asked").isFalse();
		assertThat(isOpen(renewed)).as("the one handed back").isTrue();
		assertThat(sent(put("/api/me/email"), asksFrom, "{}").getStatus()).isEqualTo(401);
		assertThat(db.sql("select new_email || ' ' || token_hash || ' ' || session_hash || ' ' || (expires_at - created_at)"
						+ " from email_change_token where account_id = ?").param(accountOf(HE)).query(String.class).single())
				.as("the hash and never the secret, the session that asked, and one hour")
				.isEqualTo(NEW + " " + SecretToken.hashOf(secret) + " " + SecretToken.hashOf(renewed) + " 01:00:00");
		assertThat(waiting(OTHER)).isEqualTo("drugi-novi@promena.rs");
	}

	@Test
	void openingTheLinkMovesTheAddressTellsTheOldOneAndEndsEveryOtherSession() throws Exception {
		String secret = asked();
		long his = accountOf(HE);
		clearInvocations(postman);

		assertThat(open(null, secret).getStatus()).isEqualTo(204);

		assertThat(db.sql("select email || ' ' || (email_confirmed_at = timestamptz '2026-09-02 10:00:00+00') from account"
						+ " where id = ?").param(his).query(String.class).single())
				.as("the address moved and stays confirmed since the day it was").isEqualTo(NEW + " true");

		assertThat(lettersWentTo()).containsExactly(HE);
		String moment = moment(letters().getFirst().said(), "promenjena je (.+?\\d\\d:\\d\\d)\\.");
		assertThat(letters().getFirst().said())
				.isEqualTo(WhatANoticeSays.about(Notice.THE_ADDRESS_HAS_CHANGED, MailLanguage.SERBIAN, moment));

		assertThat(isOpen(asksFrom)).as("the session he asked from stays").isTrue();
		assertThat(isOpen(hisOtherSession)).as("his other one is ended").isFalse();
		assertThat(isOpen(anotherMansSession)).as("nobody else's is").isTrue();

		for (String links : List.of("email_verification_token", "password_reset_token", "email_change_token")) {
			assertThat(howMany(links, NEW)).as("his %s", links).isZero();
			assertThat(howMany(links, OTHER)).as("the other man's %s", links).isOne();
		}

		assertThat(accountOf(OTHER)).isPositive();
	}

	private static String moment(Said said, String around) {
		Matcher found = Pattern.compile(around).matcher(said.body());
		assertThat(found.find()).isTrue();

		return found.group(1);
	}

	@Test
	void afterwardsHeSignsInWithTheNewAddressAndNotWithTheOld() throws Exception {
		open(null, asked());

		assertThat(sent(post("/api/sign-in"), null, "{\"email\": \"" + HE + "\", \"password\": \"" + PASSWORD + "\"}")
				.getStatus()).isEqualTo(401);
		assertThat(sent(post("/api/sign-in"), null, "{\"email\": \"" + NEW + "\", \"password\": \"" + PASSWORD + "\"}")
				.getStatus()).isBetween(200, 204);
	}

	@Test
	void aLinkIsSpentOnce() throws Exception {
		String secret = asked();

		assertThat(open(null, secret).getStatus()).isEqualTo(204);
		clearInvocations(postman);
		assertRefused(open(null, secret), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertThat(letters()).isEmpty();
	}

	/** A browser is told its session is over only where opening the link ended the very one it carries. */
	@Test
	void theBrowserThatOpensItLosesItsCookieOnlyWhenItsOwnSessionEnded() throws Exception {
		assertThat(open(hisOtherSession, asked()).getHeaders(HttpHeaders.SET_COOKIE).stream().filter(SessionCookie::isOne))
				.singleElement().asString().startsWith(SessionCookie.NAME + "=;").contains("Max-Age=0");
	}

	@ParameterizedTest
	@ValueSource(strings = {"nobody", "asked", "another"})
	void andKeepsItOtherwise(String who) throws Exception {
		String secret = asked();
		String cookie = switch (who) {
			case "asked" -> asksFrom;
			case "another" -> anotherMansSession;
			default -> null;
		};
		MockHttpServletResponse answer = open(cookie, secret);

		assertThat(answer.getStatus()).isEqualTo(204);
		assertThat(answer.getHeaders(HttpHeaders.SET_COOKIE)).noneMatch(SessionCookie::isOne);
	}

	@Test
	void whoReadsHisMailInEnglishIsWrittenToInEnglishBothTimes() throws Exception {
		db.sql("update account set mail_language = 'en' where email = ?").param(HE).update();

		String secret = asked();
		assertThat(letters().getLast().said().body()).contains("https://probni-portal.primer.rs/en/potvrda-nove-adrese?token=")
				.contains("BTL account");
		open(null, secret);
		assertThat(letters().getLast().said().subject()).isEqualTo("The address of your account has changed");
	}

	/** PDL P8 and the owner's answer of 10.10.2026. A body nobody can read, so the answer is given before it is looked at. */
	@ParameterizedTest
	@ValueSource(strings = {"lapsed", "noMember", "superadmin", "named"})
	void whoMayNotIsAnsweredThatTheAddressDoesNotExist(String who) throws Exception {
		String email = who + "@promena.rs";

		switch (who) {
			case "lapsed" -> member(email, "991803", false, "competitor");
			case "noMember" -> account(email, "moderator", null);
			case "superadmin" -> member(email, "991804", true, "superadmin");
			default -> member(email = THE_NAMED_ONE, "991805", true, "competitor");
		}

		MockHttpServletResponse unreadable = sent(put("/api/me/email"), session(email), "{");
		assertThat(unreadable.getStatus()).isEqualTo(404);
		assertThat(ask(session(email), NEW, PASSWORD).getStatus()).isEqualTo(404);
		assertThat(waiting(email)).isNull();
		assertThat(letters()).isEmpty();
	}

	@Test
	void aVisitorIsAskedToSignIn() throws Exception {
		assertThat(ask(null, NEW, PASSWORD).getStatus()).isEqualTo(401);
	}

	/** „Pre plaćanja” he may (PDL P8, 10.10.2026: „adresu pošte”), and a moderator who races moves his own (20.12.2026). */
	@ParameterizedTest
	@CsvSource({"nikad-platio, , false, competitor", "moderator, 991806, true, moderator"})
	void theseMayToo(String name, String number, boolean paid, String role) throws Exception {
		String email = name + "@promena.rs";
		member(email, number, paid, role);

		assertThat(ask(session(email), NEW, PASSWORD).getStatus()).isEqualTo(204);
		assertThat(waiting(email)).isEqualTo(NEW);
	}

	@ParameterizedTest
	@ValueSource(strings = {"{", "{}", "{\"email\": \"novi@promena.rs\"}", "{\"password\": \"trcim.kroz.sumu.2027\"}",
			"{\"email\": \" \", \"password\": \"trcim.kroz.sumu.2027\"}", "{\"email\": \"novi@promena.rs\", \"password\": \" \"}"})
	void aFormThatIsNotFilledInIsSaidToBe(String body) throws Exception {
		assertRefused(sent(put("/api/me/email"), asksFrom, body), 400, EmailChangeApi.THE_FORM_IS_NOT_COMPLETE);
	}

	@ParameterizedTest
	@ValueSource(strings = {"novi", "novi@", "no vi@promena.rs", "šta@promena.rs"})
	void somethingThatIsNotAnAddressIsSaidToBe(String email) throws Exception {
		assertRefused(ask(asksFrom, email, PASSWORD), 400, EmailChangeApi.THE_ADDRESS_IS_NOT_ONE);
	}

	private String missesAndLock(String email) {
		return db.sql("select failed_sign_ins || ' ' || (locked_until is not null) from account where email = ?")
				.param(email).query(String.class).single();
	}

	/** The wrong password is told before anything about the address, a taken one included, and it is counted where the door of
	 *  signing in counts. */
	@Test
	void aWrongPasswordIsRefusedAndCountedAndSaysNothingOfTheAddress() throws Exception {
		assertRefused(ask(asksFrom, OTHER, ANOTHER_PASSWORD), 400, EmailChangeApi.THE_PASSWORD_IS_WRONG);
		assertRefused(ask(asksFrom, NEW, ANOTHER_PASSWORD), 400, EmailChangeApi.THE_PASSWORD_IS_WRONG);

		assertThat(missesAndLock(HE)).isEqualTo("2 false");
		assertThat(missesAndLock(OTHER)).isEqualTo("0 false");
		assertThat(waiting(HE)).isNull();
		assertThat(letters()).isEmpty();

		asked();
		assertThat(missesAndLock(HE)).as("and a right one forgets them").isEqualTo("0 false");
	}

	@Test
	void theTenthWrongPasswordLocksHimAndThenTheRightOneIsRefusedToo() throws Exception {
		db.sql("update account set failed_sign_ins = 9 where email = ?").param(HE).update();

		assertRefused(ask(asksFrom, NEW, ANOTHER_PASSWORD), 400, EmailChangeApi.THE_PASSWORD_IS_WRONG);
		assertThat(missesAndLock(HE)).isEqualTo("10 true");
		assertRefused(ask(asksFrom, NEW, PASSWORD), 400, EmailChangeApi.THE_PASSWORD_IS_WRONG);
		assertThat(waiting(HE)).isNull();
	}

	@Test
	void theAddressHeHasIsSaidToBeHisAndOneSomebodyHasToBeTaken() throws Exception {
		db.sql("update account set email = 'Drugi@Promena.rs' where email = ?").param(OTHER).update();

		assertRefused(ask(asksFrom, " ON@promena.rs", PASSWORD), 400, EmailChangeApi.THE_ADDRESS_IS_ALREADY_HIS);
		assertRefused(ask(asksFrom, OTHER, PASSWORD), 409, EmailChangeApi.THE_ADDRESS_IS_TAKEN);
		assertRefused(ask(asksFrom, "Imenovani@promena.rs", PASSWORD), 409, EmailChangeApi.THE_ADDRESS_IS_TAKEN);
		assertThat(waiting(HE)).isNull();
		assertThat(letters()).isEmpty();
	}

	@Test
	void aNewRequestTakesThePlaceOfTheOneBefore() throws Exception {
		String first = asked();
		db.sql("update email_change_token set created_at = created_at - interval '50 minutes',"
				+ " expires_at = expires_at - interval '50 minutes' where account_id = ?").param(accountOf(HE)).update();
		String again = session(HE);

		MockHttpServletResponse answer = ask(again, "treci@promena.rs", PASSWORD);
		assertThat(answer.getStatus()).isEqualTo(204);
		String second = secretIn(letters().getLast().said());

		assertThat(db.sql("select session_hash || ' ' || (expires_at - created_at) || ' '"
						+ " || (created_at > now() - interval '10 minutes') from email_change_token where account_id = ?")
				.param(accountOf(HE)).query(String.class).single())
				.as("the whole request is the new one").isEqualTo(SecretToken.hashOf(newSecretOf(answer)) + " 01:00:00 true");
		assertRefused(open(null, first), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertThat(open(null, second).getStatus()).isEqualTo(204);
		assertThat(accountOf("treci@promena.rs")).isPositive();
	}

	@ParameterizedTest
	@ValueSource(strings = {"null", "nije json", "{}", "{\"token\": \" \"}", "{\"token\": \"nema-ga\"}"})
	void aLinkThatIsNotOneOpensNothing(String body) throws Exception {
		assertRefused(sent(post("/api/email-change"), null, body), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
	}

	/** By the server's clock, on both sides of the moment it ends. */
	@Test
	void aLinkThatRanOutOpensNothingAndOneWithAMinuteLeftDoes() throws Exception {
		String secret = asked();
		Instant now = clock.instant();

		ends(now.minusSeconds(1));
		assertRefused(open(null, secret), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertNothingMoved();

		ends(now.plusSeconds(60));
		assertThat(open(null, secret).getStatus()).isEqualTo(204);
	}

	private void ends(Instant at) {
		db.sql("update email_change_token set created_at = ?, expires_at = ? where account_id = ?")
				.params(java.sql.Timestamp.from(at.minusSeconds(3600)), java.sql.Timestamp.from(at), accountOf(HE)).update();
	}

	/** The three kinds of link are three tables, and each route opens its own. */
	@Test
	void noOtherLinkOpensThisAndThisOpensNoOther() throws Exception {
		String secret = asked();
		SecretToken confirms = SecretToken.fresh();
		SecretToken resets = SecretToken.fresh();
		db.sql("insert into email_verification_token (account_id, token_hash) values (?, ?)")
				.params(accountOf(HE), confirms.hash()).update();
		db.sql("insert into password_reset_token (account_id, token_hash) values (?, ?)")
				.params(accountOf(HE), resets.hash()).update();

		assertRefused(open(null, confirms.secret()), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertRefused(open(null, resets.secret()), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertRefused(sent(post("/api/email-confirmation"), null, "{\"token\": \"" + secret + "\"}"), 400,
				EmailConfirmationApi.THE_LINK_IS_NOT_VALID);
		assertRefused(sent(post("/api/password-reset"), null, reset(secret)), 400, "theLinkIsNotValid");
		assertThat(waiting(HE)).isEqualTo(NEW);
		assertThat(open(null, secret).getStatus()).isEqualTo(204);
	}

	private static String reset(String secret) {
		return "{\"token\": \"" + secret + "\", \"password\": \"" + ANOTHER_PASSWORD + "\", \"passwordRepeat\": \""
				+ ANOTHER_PASSWORD + "\"}";
	}

	/** Whoever asked with the old password may be the one the new one keeps out, and an address the administration has
	 *  corrected is not to be moved by a link asked for before it. Each takes away HIS request and leaves the other man's. */
	@ParameterizedTest
	@ValueSource(strings = {"changed", "reset", "corrected"})
	void whatMakesAWaitingRequestVoid(String how) throws Exception {
		String secret = asked();
		SecretToken resets = SecretToken.fresh();
		db.sql("insert into password_reset_token (account_id, token_hash) values (?, ?)")
				.params(accountOf(HE), resets.hash()).update();
		account("glavni@promena.rs", "superadmin", null);

		MockHttpServletResponse done = switch (how) {
			case "changed" -> sent(put("/api/me/password"), asksFrom, "{\"oldPassword\": \"" + PASSWORD
					+ "\", \"password\": \"" + ANOTHER_PASSWORD + "\", \"passwordRepeat\": \"" + ANOTHER_PASSWORD + "\"}");
			case "reset" -> sent(post("/api/password-reset"), null, reset(resets.secret()));
			default -> sent(put("/api/members/991802/data"), session("glavni@promena.rs"),
					"{\"email\": \"ispravljena@promena.rs\"}");
		};

		assertThat(done.getStatus()).as(done.getContentAsString()).isBetween(200, 204);
		assertRefused(open(null, secret), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertThat(db.sql("select new_email from email_change_token").query(String.class).list())
				.containsExactly("drugi-novi@promena.rs");
	}

	@Test
	void anAddressSomebodyTookWhileTheLinkWaitedIsSaidToBeTakenAndNothingMoves() throws Exception {
		String secret = asked();
		account("NOVI@promena.rs", "competitor", null);
		clearInvocations(postman);

		assertRefused(open(hisOtherSession, secret), 409, EmailChangeApi.THE_ADDRESS_IS_TAKEN);
		assertThat(accountOf(HE)).isPositive();
		assertNothingMoved();
		assertThat(waiting(HE)).isEqualTo(NEW);
		assertThat(letters()).isEmpty();
	}

	/** The settings came to name one of the two addresses while the link waited: his own, or the one he asked for. */
	@ParameterizedTest
	@ValueSource(strings = {"old", "new"})
	void aLinkOverTheSuperadminsAddressOpensNothing(String which) throws Exception {
		String secret = asked();

		if (which.equals("old")) {
			db.sql("update account set email = ? where email = ?").params(THE_NAMED_ONE, HE).update();
		} else {
			db.sql("update email_change_token set new_email = ? where account_id = ?").params(THE_NAMED_ONE, accountOf(HE))
					.update();
		}

		assertRefused(open(null, secret), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertThat(accountOf(which.equals("old") ? THE_NAMED_ONE : HE)).isPositive();
	}

	/** And the log says which account and what kind of failure, never the address the library quoted in its words. */
	@Test
	void aRelayThatDoesNotTakeALetterStopsNeitherStep(CapturedOutput output) throws Exception {
		doThrow(new MailSendException("Illegal address " + NEW + " after " + HE,
				new IllegalStateException("cannot send to " + NEW + " or " + HE)))
				.when(postman).send(any(Said.class), anyString());
		long his = accountOf(HE);

		assertThat(ask(asksFrom, NEW, PASSWORD).getStatus()).isEqualTo(204);
		assertThat(open(null, secretIn(letters().getLast().said())).getStatus()).isEqualTo(204);
		assertThat(accountOf(NEW)).isPositive();

		assertThat(output.getOut()).contains("account " + his + " confirms its new address did not go out",
						"notice to the old address of account " + his, "(MailSendException after IllegalStateException)")
				.doesNotContain(NEW, HE);
	}

	/** The requests stopped behind his account as this class holds it, in this order, and what each was answered. */
	private List<String> behindHisAccount(Consumer<JdbcClient> meanwhile, List<Callable<MockHttpServletResponse>> asking)
			throws Exception {
		ExecutorService pressing = Executors.newFixedThreadPool(asking.size());

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select id from account where id = ? for update").param(accountOf(HE)).query(Long.class).single();
			List<Future<MockHttpServletResponse>> pressed = new ArrayList<>();

			for (Callable<MockHttpServletResponse> one : asking) {
				pressed.add(pressing.submit(one));
				holding.untilBehind(pressed.size(), pressed);
			}

			meanwhile.accept(holding.db());
			holding.commit();
			List<String> answers = new ArrayList<>();

			for (Future<MockHttpServletResponse> one : pressed) {
				MockHttpServletResponse answer = one.get(30, TimeUnit.SECONDS);
				answers.add(answer.getStatus() + answer.getContentAsString());
			}

			return answers;
		} finally {
			pressing.shutdownNow();
		}
	}

	private static final Consumer<JdbcClient> NOTHING = held -> { };

	@Test
	void twoRequestsAtOnceLeaveOneAndTheLinkOfTheLast() throws Exception {
		AtomicReference<MockHttpServletResponse> first = new AtomicReference<>();
		AtomicReference<MockHttpServletResponse> second = new AtomicReference<>();

		assertThat(behindHisAccount(NOTHING, List.of(() -> kept(first, ask(asksFrom, "prva@promena.rs", PASSWORD)),
				() -> kept(second, ask(asksFrom, "druga@promena.rs", PASSWORD))))).containsExactly("204", "204");

		/* ONLY THE FIRST IS HANDED A COOKIE: the secret the second made was never written, so handing it over would put a
		   dead one over the live one. And the session the first renewed lasts its thirty days from now (finding S3 of the
		   review of PR 1022). */
		assertThat(newSecretOf(first.get())).isNotEqualTo(asksFrom);
		assertThat(second.get().getCookie(SessionCookie.NAME)).isNull();
		assertThat(db.sql("select expires_at from account_session where account_id = ? and token_hash = ?")
				.params(accountOf(HE), SecretToken.hashOf(newSecretOf(first.get()))).query(Timestamp.class).single().toInstant())
				.isAfter(clock.instant().plus(Duration.ofDays(29)));

		Map<String, String> secrets = Map.of(letters().get(0).to(), secretIn(letters().get(0).said()), letters().get(1).to(),
				secretIn(letters().get(1).said()));
		assertThat(waiting(HE)).isEqualTo("druga@promena.rs");
		/* THE SECOND CAME ON A COOKIE THE FIRST HAD ALREADY REPLACED, and the request still names the session the first
		   one renewed, so opening the link does not sign that device out. */
		List<String> named = db.sql("select s.token_hash from account_session s join email_change_token t"
						+ " on t.account_id = s.account_id and t.session_hash = s.token_hash where s.account_id = ?")
				.param(accountOf(HE)).query(String.class).list();
		assertThat(named).as("the waiting request names a session that is open").hasSize(1);
		String renewed = named.getFirst();
		assertRefused(open(null, secrets.get("prva@promena.rs")), 400, EmailChangeApi.THE_LINK_IS_NOT_VALID);
		assertThat(open(null, secrets.get("druga@promena.rs")).getStatus()).isEqualTo(204);
		assertThat(db.sql("select token_hash from account_session where account_id = ?").param(accountOf("druga@promena.rs"))
				.query(String.class).list()).containsExactly(renewed);
	}

	private static MockHttpServletResponse kept(AtomicReference<MockHttpServletResponse> in, MockHttpServletResponse answer) {
		in.set(answer);

		return answer;
	}

	/**
	 * A SIGN-OUT THAT IS ON ITS WAY WHEN THE REQUEST ARRIVES WINS (finding N6 of the review of PR 1022): the request waits
	 * for it, and nothing is written and no letter goes for a session that has ended.
	 */
	@Test
	void aRequestWhoseSessionIsEndedMeanwhileChangesNothingAndSendsNothing() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try (AHeldTransaction signingOut = new AHeldTransaction(pool)) {
			signingOut.db().sql("delete from account_session where token_hash = ?").param(SecretToken.hashOf(asksFrom)).update();
			Future<MockHttpServletResponse> pressed = pressing.submit(() -> ask(asksFrom, NEW, PASSWORD));
			signingOut.untilBehind(1, List.of(pressed));
			signingOut.commit();

			MockHttpServletResponse answer = pressed.get(30, TimeUnit.SECONDS);
			assertThat(answer.getStatus()).isEqualTo(401);
			assertThat(answer.getCookie(SessionCookie.NAME)).isNull();
		} finally {
			pressing.shutdownNow();
		}

		assertThat(waiting(HE)).isNull();
		assertThat(letters()).isEmpty();
	}

	/**
	 * THE ANSWER IS GONE BEFORE THE RELAY IS ASKED (finding N1 of the review of PR 1022), so the browser already holds the
	 * new secret while the letter is on its way, and a sign-out sent in that time ends the session it names.
	 */
	@Test
	void theAnswerWithTheNewCookieIsGoneBeforeTheLetterIsSent() throws Exception {
		AtomicReference<String> gone = new AtomicReference<>();
		doAnswer(sending -> {
			HttpServletResponse answer = ((ServletRequestAttributes) RequestContextHolder.currentRequestAttributes())
					.getResponse();
			gone.set(answer.isCommitted() + " " + answer.getStatus() + " " + answer.getHeader(HttpHeaders.SET_COOKIE));
			return null;
		}).when(postman).send(any(Said.class), anyString());

		MockHttpServletResponse asked = ask(asksFrom, NEW, PASSWORD);

		assertThat(gone.get()).startsWith("true 204 " + SessionCookie.NAME + "=" + newSecretOf(asked) + ";");
	}

	/**
	 * A SESSION THAT IS OPEN IS NOT CALLED SIGNED OUT (finding N3 of the review of PR 1032): another request with the same
	 * cookie may give the session a new secret after this one has been let in, here at the first thing the route asks.
	 */
	@Test
	void aSessionGivenANewSecretWhileThisRequestWasBeingReadIsStillOpen() throws Exception {
		doAnswer(asked -> {
			db.sql("update account_session set token_hash = ? where token_hash = ?")
					.params(SecretToken.fresh().hash(), SecretToken.hashOf(asksFrom)).update();
			return Optional.empty();
		}).when(door).aChangeOfAddress(anyLong(), any());

		assertThat(ask(asksFrom, NEW, PASSWORD).getStatus()).isEqualTo(204);
		assertThat(lettersWentTo()).containsExactly(NEW);
	}

	/** A request whose link has run out goes at the next pass, with the address it held; one with a minute left stays. */
	@Test
	void aRequestThatRanOutIsDeletedAndOneThatHasNotStays() throws Exception {
		asked();
		ends(clock.instant().plusSeconds(60));
		expiring.expire();
		assertThat(waiting(HE)).isEqualTo(NEW);

		ends(clock.instant().minusSeconds(1));
		expiring.expire();

		assertThat(waiting(HE)).isNull();
		assertThat(waiting(OTHER)).isEqualTo("drugi-novi@promena.rs");
		assertThat(howMany("password_reset_token", HE)).as("only the request goes").isOne();
	}

	@Test
	void aLinkOpenedTwiceAtOnceIsSpentOnceAndTheOldAddressIsToldOnce() throws Exception {
		String secret = asked();
		clearInvocations(postman);

		assertThat(behindHisAccount(NOTHING, List.of(() -> open(null, secret), () -> open(null, secret))))
				.containsExactly("204", "400{\"reason\":\"theLinkIsNotValid\"}");
		assertThat(lettersWentTo()).containsExactly(HE);
	}

	@Test
	void aLinkOpenedBehindANewRequestIsTheOldOne() throws Exception {
		String secret = asked();

		assertThat(behindHisAccount(NOTHING, List.of(() -> ask(asksFrom, "druga@promena.rs", PASSWORD), () -> open(null, secret))))
				.containsExactly("204", "400{\"reason\":\"theLinkIsNotValid\"}");
		assertThat(waiting(HE)).isEqualTo("druga@promena.rs");
	}

	/** His account goes while both his requests wait: one is an address that is not there, the other a link of nobody. */
	@Test
	void behindHisDeletionNeitherFindsHim() throws Exception {
		String secret = asked();
		clearInvocations(postman);

		assertThat(behindHisAccount(held -> held.sql("delete from account where email = ?").param(HE).update(),
				List.of(() -> ask(asksFrom, "druga@promena.rs", PASSWORD), () -> open(null, secret))))
				.containsExactly("404", "400{\"reason\":\"theLinkIsNotValid\"}");
		assertThat(letters()).isEmpty();
	}

	/** Somebody registers with the address in the instant the link is opened: the index waits for him and then decides. */
	@ParameterizedTest
	@CsvSource({"true, 409", "false, 204"})
	void anAddressBeingTakenAtThatInstantIsDecidedByWhoCommits(boolean heStays, int answered) throws Exception {
		String secret = asked();
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<MockHttpServletResponse> pressed;

			try (AHeldTransaction registering = new AHeldTransaction(pool)) {
				registering.db().sql("insert into account (first_name, last_name, email, role_id) values ('Treci', 'Covek', ?,"
						+ " (select id from role where code = 'competitor'))").param(NEW).update();
				pressed = pressing.submit(() -> open(null, secret));
				registering.untilBehind(1, List.of(pressed));

				if (heStays) {
					registering.commit();
				}
			}

			assertThat(pressed.get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(answered);
		} finally {
			pressing.shutdownNow();
		}
	}
}
