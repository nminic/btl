package com.btl.portal.web;

import com.btl.portal.domain.registration.FormStamp;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.account.SignIn;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE SERVER PINNED TO A DAY DECIDES EVERY MOMENT BY THAT DAY, the lock, the session, the links, and
 * the moments it writes for itself.
 *
 * <p>Owner, 05.12.2026, ADL „Faza 0: sva čitanja pravog sata na serveru prelaze na zajednički sat":
 * every reading of the time on the server goes through the one clock, with a setting of the day that
 * production never sets, „kako bi se i server pribio na dan suite-a". This class pins the day through
 * that SETTING ({@code btl.clock.pinned}) and not by replacing the bean, so what is measured is the
 * road a stack that pins the day really takes.
 *
 * <p><b>The day is a quarter of a century away from the machine's, and a case says so first.</b> Every
 * case here measures one of two sources of a moment against the other: the clock of the server and
 * the machine's ({@code Instant.now()}), or the clock of the server and the database's
 * ({@code now()}). On a day near the machine's the two give the same answer and a case would pass
 * whichever the code read; {@link #theDayIsFarFromTheMachinesSoEveryCaseHereTellsTheTwoApart} fails
 * loudly on the day that stops being true, rather than letting every case here quietly measure
 * nothing.
 *
 * <p><b>Each moment is measured on the side that only the pinned clock reaches.</b> With the day ahead
 * of the machine, a lock or a session or a link that has run out BY THE PINNED DAY is still running by
 * the machine's, so it is the case where something has run out that tells the two clocks apart; and a
 * moment the server writes is read back and compared with the pinned day.
 *
 * <p>The letters are not sent ({@link Postman} is replaced): what is measured is when, not what.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = {"btl.clock.pinned=" + TheServerRunsOnThePinnedDayTest.PINNED,
		/* Off the league's domain, where a pinned clock is let start (WhatTimeItIs, ADL 06.12.2026). */
		"btl.portal.address=https://probni-portal.primer.rs"})
@Transactional
class TheServerRunsOnThePinnedDayTest {

	static final String PINNED = "2051-06-15T10:00:00+02:00";

	private static final Instant THE_PINNED_MOMENT = Instant.parse("2051-06-15T08:00:00Z");

	/** How long this class may run on one context before a moment it reads stops being near the pin. */
	private static final Duration A_RUN = Duration.ofMinutes(30);

	private static final String PASSWORD = "dvanaest1234sasvim";

	private static final String MEMBER = "pribijen-dan@primer.rs";

	private static final String MODERATOR = "pribijen-moderator@primer.rs";

	private static final String SUPERADMIN = "pribijen-superadmin@primer.rs";

	/* A form opened long ago, so that what each case measures is what it says and not the shortest time
	   of filling one in (RegistrationFromAMachineTest measures that). */
	@Autowired
	private FormStamp opened;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@MockitoBean
	private Postman postman;

	@BeforeEach
	void threeAccounts() {
		account(MEMBER, "competitor");
		account(MODERATOR, "moderator");
		account(SUPERADMIN, "superadmin");
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Probic', ?,"
						+ " (select id from role where code = ?), ?, ?, ?)")
				.params(email, role, new StoredPassword().of(PASSWORD), Timestamp.from(clock.instant()),
						Timestamp.from(clock.instant()))
				.update();
	}

	private long idOf(String email) {
		return db.sql("select id from account where email = ?").param(email).query(Long.class).single();
	}

	private Instant read(String sql, Object... params) {
		return db.sql(sql).params(params).query(Timestamp.class).single().toInstant();
	}

	private MockHttpServletResponse signIn(String email, String password) throws Exception {
		return http.perform(post("/api/sign-in").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse me(String secret) throws Exception {
		return http.perform(get("/api/me").cookie(new Cookie(SessionCookie.NAME, secret)))
				.andReturn().getResponse();
	}

	private SecretToken aSession(String email, Instant lastUsed, Instant ends) {
		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values (?, ?, ?, ?, ?)")
				.params(idOf(email), session.hash(), Timestamp.from(lastUsed), Timestamp.from(lastUsed),
						Timestamp.from(ends))
				.update();

		return session;
	}

	private void lockedUntil(String email, Instant until) {
		db.sql("update account set failed_sign_ins = ?, locked_until = ? where email = ?")
				.params(SignIn.ENOUGH_MISSES_TO_LOCK, Timestamp.from(until), email).update();
	}

	private static String json(Map<String, ?> body) throws Exception {
		return new ObjectMapper().writeValueAsString(body);
	}

	/** {@code at} lies between the two readings of the clock around what wrote it, moved by {@code by}. */
	private static void writtenBetween(Instant at, Instant before, Instant after, Duration by, String what) {
		assertThat(at).as("%s was not written by the pinned clock (%s to %s, plus %s)", what, before, after, by)
				.isBetween(before.plus(by).minusMillis(1), after.plus(by).plusMillis(1));
	}

	@Test
	void theDayIsFarFromTheMachinesSoEveryCaseHereTellsTheTwoApart() {
		Instant now = clock.instant();

		assertThat(now).as("the bean does not read the pinned day: btl.clock.pinned was not honoured")
				.isBetween(THE_PINNED_MOMENT, THE_PINNED_MOMENT.plus(A_RUN));
		assertThat(Duration.between(Instant.now(), now).abs())
				.as("the pinned day has come within a year of the machine's, so the machine's clock and the"
						+ " pinned one answer alike and the cases of this class no longer tell them apart:"
						+ " move PINNED further on")
				.isGreaterThan(Duration.ofDays(365));
	}

	@Test
	void theClockRunsFromThePinnedMomentAndDoesNotStand() throws Exception {
		Instant first = clock.instant();

		Thread.sleep(20);

		assertThat(clock.instant()).as("the pinned clock stands, so no lock or session would ever run out")
				.isAfter(first);
	}

	// ---- SignInApi: the lock, and the session it opens --------------------------------------------

	@Test
	void aLockThatRanOutByThePinnedDayLetsTheRightPasswordIn() throws Exception {
		lockedUntil(MEMBER, clock.instant().minus(Duration.ofHours(1)));

		assertThat(signIn(MEMBER, PASSWORD).getStatus())
				.as("a lock that ran out an hour ago by the pinned day still held the door shut")
				.isEqualTo(204);
	}

	@Test
	void aLockThatHoldsByThePinnedDayKeepsTheRightPasswordOut() throws Exception {
		lockedUntil(MEMBER, clock.instant().plus(Duration.ofMinutes(10)));

		assertThat(signIn(MEMBER, PASSWORD).getStatus()).isEqualTo(401);
	}

	@Test
	void theTenthMissLocksForFifteenMinutesOfThePinnedDay() throws Exception {
		db.sql("update account set failed_sign_ins = ? where email = ?")
				.params(SignIn.ENOUGH_MISSES_TO_LOCK - 1, MEMBER).update();

		Instant before = clock.instant();
		assertThat(signIn(MEMBER, "pogresna-lozinka-sasvim").getStatus()).isEqualTo(401);
		Instant after = clock.instant();

		writtenBetween(read("select locked_until from account where email = ?", MEMBER), before, after,
				SignIn.LOCKED_FOR, "the lock");
	}

	@Test
	void theSessionSigningInOpensIsDatedByThePinnedDayAndOpensThePortal() throws Exception {
		Instant before = clock.instant();
		MockHttpServletResponse answer = signIn(MEMBER, PASSWORD);
		Instant after = clock.instant();

		assertThat(answer.getStatus()).isEqualTo(204);

		long account = idOf(MEMBER);
		writtenBetween(read("select created_at from account_session where account_id = ?", account),
				before, after, Duration.ZERO, "the opening of the session");
		writtenBetween(read("select last_used_at from account_session where account_id = ?", account),
				before, after, Duration.ZERO, "the last use of the session");
		writtenBetween(read("select expires_at from account_session where account_id = ?", account),
				before, after, SessionLife.LASTS, "the end of the session");

		assertThat(me(answer.getCookie(SessionCookie.NAME).getValue()).getStatus())
				.as("the session signing in opened had already run out by the pinned day")
				.isEqualTo(200);
	}

	// ---- WhoIsAsking: the life of a session and its renewal ----------------------------------------

	@Test
	void aSessionThatRanOutByThePinnedDayOpensNothing() throws Exception {
		Instant now = clock.instant();
		SecretToken ended = aSession(MEMBER, now.minus(Duration.ofDays(31)), now.minus(Duration.ofHours(1)));
		SecretToken open = aSession(MEMBER, now.minus(Duration.ofHours(1)), now.plus(Duration.ofHours(1)));

		assertThat(me(ended.secret()).getStatus())
				.as("a session that ran out an hour ago by the pinned day still opened the portal")
				.isEqualTo(401);
		assertThat(me(open.secret()).getStatus()).isEqualTo(200);
	}

	@Test
	void aSessionLastUsedTwoPinnedDaysAgoIsRenewedFromThePinnedDay() throws Exception {
		Instant now = clock.instant();
		SecretToken session = aSession(MEMBER, now.minus(Duration.ofDays(2)), now.plus(Duration.ofDays(1)));

		Instant before = clock.instant();
		MockHttpServletResponse answer = me(session.secret());
		Instant after = clock.instant();

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answer.getCookie(SessionCookie.NAME))
				.as("a session last used two days ago by the pinned day was not renewed").isNotNull();
		writtenBetween(read("select expires_at from account_session where token_hash = ?", session.hash()),
				before, after, SessionLife.LASTS, "the renewed end of the session");
	}

	@Test
	void aSessionUsedAnHourAgoByThePinnedDayIsLeftAlone() throws Exception {
		/* To the microsecond, which is what the column keeps: the row is compared with this moment
		   exactly, and a clock that reads tenths of a microsecond would fail it nine times in ten. */
		Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
		Instant ends = now.plus(Duration.ofDays(1));
		SecretToken session = aSession(MEMBER, now.minus(Duration.ofHours(1)), ends);

		MockHttpServletResponse answer = me(session.secret());

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answer.getCookie(SessionCookie.NAME)).isNull();
		assertThat(read("select expires_at from account_session where token_hash = ?", session.hash()))
				.isEqualTo(ends);
	}

	// ---- EmailConfirmationApi: the end of the link -------------------------------------------------

	private String aConfirmationLink(String email, Instant ends) {
		db.sql("update account set email_confirmed_at = null where email = ?").param(email).update();
		SecretToken link = SecretToken.fresh();

		db.sql("insert into email_verification_token (account_id, token_hash, expires_at) values (?, ?, ?)")
				.params(idOf(email), link.hash(), Timestamp.from(ends)).update();

		return link.secret();
	}

	private MockHttpServletResponse confirm(String token) throws Exception {
		return http.perform(post("/api/email-confirmation").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("token", token))))
				.andReturn().getResponse();
	}

	private boolean confirmed(String email) {
		return db.sql("select email_confirmed_at is not null from account where email = ?")
				.param(email).query(Boolean.class).single();
	}

	@Test
	void aConfirmationLinkThatRanOutByThePinnedDayConfirmsNothing() throws Exception {
		String token = aConfirmationLink(MEMBER, clock.instant().minus(Duration.ofHours(1)));

		assertThat(confirm(token).getStatus()).isEqualTo(400);
		assertThat(confirmed(MEMBER))
				.as("a link that ran out an hour ago by the pinned day confirmed the address").isFalse();
	}

	@Test
	void aConfirmationLinkStillRunningByThePinnedDayConfirms() throws Exception {
		String token = aConfirmationLink(MEMBER, clock.instant().plus(Duration.ofHours(1)));

		assertThat(confirm(token).getStatus()).isEqualTo(204);
		assertThat(confirmed(MEMBER)).isTrue();
	}

	// ---- MePasswordApi: the lock, and the session the new secret is dated by ------------------------

	private MockHttpServletResponse changePassword(SecretToken session) throws Exception {
		return http.perform(put("/api/me/password").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session.secret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("oldPassword", PASSWORD, "password", "sasvim-nova-lozinka-42",
								"passwordRepeat", "sasvim-nova-lozinka-42"))))
				.andReturn().getResponse();
	}

	@Test
	void aLockThatRanOutByThePinnedDayLetsThePasswordBeChangedAndDatesTheNewSecretByIt() throws Exception {
		Instant now = clock.instant();
		SecretToken session = aSession(MODERATOR, now.minus(Duration.ofHours(1)), now.plus(Duration.ofHours(1)));
		lockedUntil(MODERATOR, now.minus(Duration.ofHours(1)));

		Instant before = clock.instant();
		MockHttpServletResponse answer = changePassword(session);
		Instant after = clock.instant();

		assertThat(answer.getStatus())
				.as("a lock that ran out an hour ago by the pinned day still refused the old password")
				.isEqualTo(204);
		writtenBetween(read("select expires_at from account_session where account_id = ?", idOf(MODERATOR)),
				before, after, SessionLife.LASTS, "the end of the session the new secret belongs to");
	}

	@Test
	void aLockThatHoldsByThePinnedDayRefusesTheChange() throws Exception {
		Instant now = clock.instant();
		SecretToken session = aSession(MODERATOR, now.minus(Duration.ofHours(1)), now.plus(Duration.ofHours(1)));
		lockedUntil(MODERATOR, now.plus(Duration.ofMinutes(10)));

		assertThat(changePassword(session).getStatus()).isEqualTo(400);
	}

	// ---- PasswordResetApi: the end of every link that sets a password, and the ends it writes --------

	private String aResetLink(String email, Instant ends) {
		SecretToken link = SecretToken.fresh();

		db.sql("insert into password_reset_token (account_id, token_hash, expires_at) values (?, ?, ?)")
				.params(idOf(email), link.hash(), Timestamp.from(ends)).update();

		return link.secret();
	}

	private MockHttpServletResponse reset(String token) throws Exception {
		return http.perform(post("/api/password-reset").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("token", token, "password", "sasvim-nova-lozinka-42",
								"passwordRepeat", "sasvim-nova-lozinka-42"))))
				.andReturn().getResponse();
	}

	@Test
	void aResetLinkThatRanOutByThePinnedDaySetsNothing() throws Exception {
		MockHttpServletResponse answer = reset(aResetLink(MEMBER, clock.instant().minus(Duration.ofHours(1))));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(answer.getContentAsString()).contains(PasswordResetApi.THE_LINK_IS_NOT_VALID);
	}

	@Test
	void aResetLinkStillRunningByThePinnedDaySetsThePassword() throws Exception {
		assertThat(reset(aResetLink(MEMBER, clock.instant().plus(Duration.ofHours(1)))).getStatus())
				.isEqualTo(204);
	}

	@Test
	void aLinkAskedForIsGivenItsHourByThePinnedDayAndOpensOnIt() throws Exception {
		Instant before = clock.instant();
		assertThat(http.perform(post("/api/password-reset/request").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("email", MEMBER))))
				.andReturn().getResponse().getStatus()).isEqualTo(204);
		Instant after = clock.instant();

		writtenBetween(read("select expires_at from password_reset_token where account_id = ?", idOf(MEMBER)),
				before, after, Message.SET_A_NEW_PASSWORD.lasts(), "the end of the link that was asked for");
	}

	@Test
	void aModeratorIsInvitedOnThePinnedDayWithAnHourOfIt() throws Exception {
		SecretToken superadmin = ASessionOfACase.openFor(db, SUPERADMIN, clock.instant());
		String invited = "pozvani-moderator@primer.rs";

		Instant before = clock.instant();
		assertThat(http.perform(post("/api/moderators").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, superadmin.secret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("firstName", "Pozvani", "lastName", "Moderator", "email", invited))))
				.andReturn().getResponse().getStatus()).isBetween(200, 299);
		Instant after = clock.instant();

		writtenBetween(read("select created_at from account where email = ?", invited), before, after,
				Duration.ZERO, "the moment the moderator's account was written");
		writtenBetween(read("select expires_at from password_reset_token where account_id = ?", idOf(invited)),
				before, after, Message.INVITED_AS_A_MODERATOR.lasts(), "the end of the moderator's invitation");
	}

	/**
	 * THE ONE THE DECISION NAMES: an invitation of a member is given its end by the pinned clock and
	 * opened on it. Until 05.12.2026 the end was written by the bean and judged by the machine.
	 */
	@Test
	void anInvitationOfAMemberIsMintedAndOpenedOnThePinnedDay() throws Exception {
		SecretToken invitation = SecretToken.fresh();
		Instant ends = AnInvitationOfAMember.mint(db, clock, idOf(MEMBER), invitation);

		assertThat(ends).isAfter(clock.instant());
		assertThat(reset(invitation.secret()).getStatus()).isEqualTo(204);
	}

	// ---- The accounts the portal writes are dated by the pinned day ---------------------------------

	private long aTownOfTheCodebook() {
		return db.sql("select geonames_id from place order by rank limit 1").query(Long.class).single();
	}

	private Map<String, Object> aGrownUp(String email) {
		Map<String, Object> form = new LinkedHashMap<>();

		form.put("firstName", "Pribijen");
		form.put("lastName", "Danic");
		form.put("fatherName", "Otac");
		form.put("birthDate", LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).minusYears(30).toString());
		form.put("gender", "M");
		form.put("beginner", true);
		form.put("email", email);
		form.put("address", "Ulica slobode 15/4");
		form.put("placeId", aTownOfTheCodebook());
		form.put("idNumber", "AB1234567");
		form.put("shirtSize", "L");
		form.put("healthStatement", true);
		form.put("formOpened", opened.openedAt(clock.instant().minusSeconds(60)));

		return form;
	}

	@Test
	void aRegistrationIsWrittenOnThePinnedDay() throws Exception {
		String email = "registrovan-pribijen@primer.rs";
		Map<String, Object> form = aGrownUp(email);
		form.put("password", PASSWORD);
		form.put("passwordRepeat", PASSWORD);
		form.put("phone", "+381601234567");

		Instant before = clock.instant();
		MockHttpServletResponse answer = http.perform(post("/api/registration").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(json(form)))
				.andReturn().getResponse();
		Instant after = clock.instant();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isBetween(200, 299);
		writtenBetween(read("select created_at from account where email = ?", email), before, after,
				Duration.ZERO, "the moment the registered account was written");
	}

	@Test
	void aMemberEnteredByTheAdministrationIsWrittenOnThePinnedDay() throws Exception {
		SecretToken superadmin = ASessionOfACase.openFor(db, SUPERADMIN, clock.instant());
		String email = "upisan-pribijen@primer.rs";

		Instant before = clock.instant();
		MockHttpServletResponse answer = http.perform(post("/api/competitors").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, superadmin.secret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(json(Map.of("members", List.of(aGrownUp(email))))))
				.andReturn().getResponse();
		Instant after = clock.instant();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isBetween(200, 299);
		writtenBetween(read("select created_at from account where email = ?", email), before, after,
				Duration.ZERO, "the moment the entered account was written");
	}
}
