package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.statement.ASyntheticStatement;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE ROWS OF MEMBERS ARE TAKEN IN THE ORDER OF THEIR KEYS BY THE DELETION OF A MEMBER AND BY THE ACTIVATION THAT
 * WRITES A REFERRER'S REWARD (findings S1 and S2 of the narrow round 4 of PR 943, both measured as {@code deadlock
 * detected}).
 *
 * <p><b>The class.</b> Three writers hold the rows of two or more members in one transaction: the save of a league's
 * results ({@code ResultsByTheLeagueApi}, every member it names in one statement, {@code order by id for update}), the
 * deletion of a member (himself, every partner of a pair of his, every member he brought in), and an activation that
 * writes a reward (the member and his referrer). Any two of them that take the same two rows in opposite orders are a
 * cycle. The order all three now keep is the keys' ({@link CompetitorWriteApi#holdHimAndEveryMemberHisGoingTouches},
 * {@link BalanceBook#holdTheOlderReferrerFirst}).
 *
 * <p><b>How a case puts the requests in one order.</b> Committed rows and requests that really overlap, so not
 * {@code @Transactional}. A connection of the case holds something the first request needs, the first request is
 * stopped behind it, the second request is sent and stopped too, and only then is the hold let go; each stop is the
 * lock manager's ({@link BlockedBehindThisHold}), never a sleep. A save of results is its exact statement in a
 * transaction of its own, the shape {@code AReferrerIsHeldWhileHisRewardIsWorkedOutTest} uses.
 *
 * <p><b>The axes, each with both states.</b> Which key is the smaller (the man going or the member he touches; the
 * referrer or his member); which came first (the deletion or the other writer); what the touched member is (a partner,
 * who is named, or a member brought in, whose row is written); which road deletes (the administration, the member
 * himself, the administration deleting a registration, the twelve months); and which door activates (every door that
 * reaches {@link BalanceBook#aReferralWasActivated}). What is asserted is the one consistent outcome: nobody meets a
 * deadlock and every request is answered as it is answered alone.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheRowsOfMembersAreTakenInTheOrderOfTheirKeysTest {

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String CASHIER = "redosled-kljuceva-blagajnik@primer.rs";

	private static final int STATEMENT = 9511;

	private static final String A_TOWN_IN_SERBIA = "(select id from place where country_id = (select id from country"
			+ " where code = 'RS') order by rank limit 1)";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock theTwentySixthOfNovember() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private PlatformTransactionManager transactions;

	@Autowired
	private CompetitorWriteApi members;

	@Autowired
	private ProfilesPastTheirKeepingAreDeleted pastTheirKeeping;

	private final List<Long> made = new ArrayList<>();

	private final List<String> emails = new ArrayList<>();

	private int issued;

	private String cookie;

	@BeforeEach
	void aCashierOverTheMembers() {
		made.clear();
		emails.clear();
		account(CASHIER, null, "moderator", NOW);

		for (String right : List.of(RosterApi.PAYMENTS, CompetitorApi.OVER_THE_MEMBERS)) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(CASHIER, right).update();
		}

		cookie = ASessionOfACase.openFor(db, CASHIER, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		List<Long> lines = db.sql("select l.id from bank_statement_line l join bank_statement s on s.id ="
				+ " l.statement_id where s.number = ?").param(STATEMENT).query(Long.class).list();

		for (long one : lines) {
			db.sql("update bank_statement_line set payment_id = null where id = ?").param(one).update();
			db.sql("delete from bank_statement_line_man_gone where line_id = ?").param(one).update();
			db.sql("delete from balance_entry where statement_line_id = ?").param(one).update();
		}

		for (long man : made) {
			db.sql("delete from message where to_id = ?").param(man).update();
			db.sql("delete from balance_entry where competitor_id = ? or referred_competitor_id = ?")
					.params(man, man).update();
			db.sql("delete from membership_change where competitor_id = ?").param(man).update();
			db.sql("delete from membership where competitor_id = ?").param(man).update();
			db.sql("delete from payment where competitor_id = ?").param(man).update();
			db.sql("delete from racing_pair where man_id = ? or woman_id = ?").params(man, man).update();
			db.sql("update competitor set referred_by = null where id = ?").param(man).update();
		}

		/* AND WHAT THE DELETED LEFT WITHOUT A NAME: a reward written to a referrer who then went, and the payments of
		   members deleted in a case, both of which V79 keeps with an empty key. */
		db.sql("delete from balance_entry where competitor_id is null and recorded_by = (select id from account"
				+ " where email = ?)").param(CASHIER).update();

		for (long one : lines) {
			db.sql("delete from bank_statement_line where id = ?").param(one).update();
		}

		db.sql("delete from bank_statement where number = ?").param(STATEMENT).update();

		for (String email : emails) {
			db.sql("delete from account_session where account_id in (select id from account where email = ?)")
					.param(email).update();
			db.sql("delete from account_admin_right where account_id in (select id from account where email = ?)")
					.param(email).update();
			db.sql("delete from account where email = ?").param(email).update();
		}

		for (long man : made) {
			db.sql("delete from competitor where id = ?").param(man).update();
		}
	}

	/** A member in Serbia, inserted now, so his key is larger than every member a case made before him. */
	private long member(String first, String last, String gender, boolean numbered) {
		String number = numbered ? String.format("0951%02d", ++issued) : null;

		if (!numbered) {
			issued++;
		}

		long id = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, ?, ?, date '1990-05-15', "
						+ A_TOWN_IN_SERBIA + ", 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, last, gender, String.format("00ab95%010x", issued))
				.query(Long.class).single();
		made.add(id);

		return id;
	}

	private String numberOf(long member) {
		return db.sql("select member_number from competitor where id = ?").param(member).query(String.class).single();
	}

	private void broughtIn(long member, long by) {
		db.sql("update competitor set referred_by = ? where id = ?").params(by, member).update();
	}

	private void aPair(long man, long woman) {
		db.sql("insert into racing_pair (season, man_id, woman_id) values (2028, ?, ?)").params(man, woman).update();
	}

	private void account(String email, Long member, String role, Instant opened) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Nalog', ?, (select id from role where"
						+ " code = ?), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv', ?, ?)")
				.params(email, role, member, Timestamp.from(opened), Timestamp.from(opened)).update();
		emails.add(email);
	}

	private String sessionOf(String email) {
		return ASessionOfACase.openFor(db, email, clock.instant()).secret();
	}

	/** What a request came to: its status, or what it threw, with the deepest cause, so a deadlock is named. */
	private String sent(RequestBuilder request) {
		try {
			return "HTTP " + http.perform(request).andReturn().getResponse().getStatus();
		} catch (Exception thrown) {
			return named(thrown);
		}
	}

	private static String named(Exception thrown) {
		Throwable cause = thrown;

		while (cause.getCause() != null) {
			cause = cause.getCause();
		}

		return "THROWN " + cause.getMessage();
	}

	private String deletedByTheAdministration(long member) {
		return sent(delete("/api/competitors/" + numberOf(member) + "?account=delete").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)));
	}

	/** The exact statement of {@code ResultsByTheLeagueApi#judged}, in a transaction of its own. */
	private String aSaveOfResultsOver(long... these) {
		List<Long> ids = new ArrayList<>();

		for (long one : these) {
			ids.add(one);
		}

		try (AHeldTransaction save = new AHeldTransaction(pool)) {
			save.db().sql("select id from competitor where id in (:ids) order by id for update").param("ids", ids)
					.query(Long.class).list();
			save.commit();

			return "locked both";
		} catch (Exception failure) {
			return "THROWN " + failure.getMessage();
		}
	}

	private record Came(String first, String second) {

		void assertNoDeadlock() {
			assertThat(first + " | " + second).as("the database broke a deadlock").doesNotContain("deadlock");
		}
	}

	/**
	 * The case holds what {@code stop} takes, the first request is sent and stopped, the second is sent and stopped,
	 * and the hold is let go.
	 */
	private Came raced(Consumer<JdbcClient> stop, Callable<String> first, Callable<String> second) throws Exception {
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();

		try {
			Future<String> one;
			Future<String> other;

			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				assertThat(holding.behind()).as("nothing is submitted yet").isZero();

				stop.accept(holding.db());
				one = two.submit(first);
				submitted.add(one);
				holding.untilBehind(1, submitted);
				other = two.submit(second);
				submitted.add(other);
				holding.untilBehind(2, submitted);
				holding.commit();
			}

			return new Came(one.get(60, TimeUnit.SECONDS), other.get(60, TimeUnit.SECONDS));
		} finally {
			two.shutdownNow();
		}
	}

	private static Consumer<JdbcClient> holdingTheRowOf(long member) {
		return holding -> holding.sql("select id from competitor where id = ? for update").param(member)
				.query(Long.class).single();
	}

	/** A table held {@code in share mode}, which stops every insert into it and no reading of it. */
	private static Consumer<JdbcClient> holdingTheTable(String table) {
		return holding -> holding.sql("lock table " + table + " in share mode").update();
	}

	private boolean stands(long man) {
		return db.sql("select count(*) from competitor where id = ?").param(man).query(Long.class).single() == 1;
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* THE HOLD ITSELF                                                                                              */
	/* ------------------------------------------------------------------------------------------------------------ */

	/** Which of the four row locks another transaction may still take on a member, asked with {@code nowait}. */
	private String whatIsLeftOf(long member) throws Exception {
		StringBuilder left = new StringBuilder();

		for (String mode : List.of("key share", "share", "no key update", "update")) {
			try (AHeldTransaction probe = new AHeldTransaction(pool)) {
				probe.db().sql("select id from competitor where id = ? for " + mode + " nowait").param(member)
						.query(Long.class).list();
				left.append(left.isEmpty() ? "" : ", ").append(mode);
			} catch (Exception refused) {
				assertThat(named(refused)).as("a probe failed for another reason").contains("could not obtain lock");
			}
		}

		return left.isEmpty() ? "nothing" : left.toString();
	}

	/** The hold taken in a transaction of its own, kept until {@code release} counts down. */
	private Future<?> holding(ExecutorService thread, long gone, CountDownLatch held, CountDownLatch release) {
		return thread.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
			members.holdHimAndEveryMemberHisGoingTouches(gone);
			held.countDown();

			try {
				assertThat(release.await(60, TimeUnit.SECONDS)).isTrue();
			} catch (InterruptedException stopped) {
				Thread.currentThread().interrupt();
			}

			status.setRollbackOnly();
		}));
	}

	/**
	 * EACH ROW AS HARD AS THE DELETION NEEDS IT AND NO HARDER: he himself {@code for update}, a partner of a pair
	 * {@code for key share} (he is named in a message), a member he brought in {@code for no key update} (his row is
	 * written), and a member who is neither not at all.
	 */
	@Test
	void himselfForUpdateAPartnerForKeyShareAMemberHeBroughtInForNoKeyUpdateAndNobodyElse() throws Exception {
		long partner = member("Partnerka", "Drzana", "F", true);
		long gone = member("Odlazeci", "Drzan", "M", true);
		long brought = member("Doveden", "Drzan", "M", false);
		long nobody = member("Niko", "Nebitan", "M", false);
		aPair(gone, partner);
		broughtIn(brought, gone);

		ExecutorService thread = Executors.newSingleThreadExecutor();
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);

		try {
			Future<?> hold = holding(thread, gone, held, release);
			assertThat(held.await(30, TimeUnit.SECONDS)).isTrue();

			assertThat(whatIsLeftOf(gone)).as("himself").isEqualTo("nothing");
			assertThat(whatIsLeftOf(partner)).as("a partner").isEqualTo("key share, share, no key update");
			assertThat(whatIsLeftOf(brought)).as("a member he brought in").isEqualTo("key share");
			assertThat(whatIsLeftOf(nobody)).as("a member who is neither").isEqualTo("key share, share, no key update, update");

			release.countDown();
			hold.get(30, TimeUnit.SECONDS);
		} finally {
			release.countDown();
			thread.shutdownNow();
		}
	}

	/**
	 * A PAIR WRITTEN WHILE THE HOLD WAITS FOR HIS ROW IS HELD TOO. A transaction of the case holds his row
	 * {@code for no key update}, which stops the hold and lets a new pair through (a pair names him with
	 * {@code FOR KEY SHARE}); a second transaction writes the pair and commits; the first lets go. The hold read him
	 * with no partner, so it reads again under its locks, finds her, and takes every row again in order.
	 */
	@Test
	void aPairWrittenWhileTheHoldWaitsForHisRowIsHeldToo() throws Exception {
		long gone = member("Odlazeci", "Cekani", "M", true);
		long newcomer = member("Partnerka", "Pridosla", "F", true);

		ExecutorService thread = Executors.newSingleThreadExecutor();
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);

		try {
			Future<?> hold;

			try (AHeldTransaction him = new AHeldTransaction(pool)) {
				him.db().sql("select id from competitor where id = ? for no key update").param(gone)
						.query(Long.class).single();

				hold = holding(thread, gone, held, release);
				him.untilBehind(1, List.of(hold));

				try (AHeldTransaction pairing = new AHeldTransaction(pool)) {
					pairing.db().sql("insert into racing_pair (season, man_id, woman_id) values (2028, ?, ?)")
							.params(gone, newcomer).update();
					pairing.commit();
				}

				him.commit();
			}

			assertThat(held.await(30, TimeUnit.SECONDS)).isTrue();
			assertThat(whatIsLeftOf(newcomer)).as("the partner who arrived while the hold waited")
					.isEqualTo("key share, share, no key update");

			release.countDown();
			hold.get(30, TimeUnit.SECONDS);
		} finally {
			release.countDown();
			thread.shutdownNow();
		}
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* S1: THE DELETION AND THE SAVE OF RESULTS                                                                     */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * S1 AS IT WAS MEASURED: the administration deletes a man whose partner has the smaller key, and a save of results
	 * over both of them arrives while the deletion is under way. The deletion is stopped at the message it writes her
	 * (the case holds the table of messages), the save behind it. Held him first and her only when it told her, the
	 * deletion waited for her while the save, holding her, waited for him.
	 */
	@Test
	void aSaveOverAManAndHisPartnerWithTheSmallerKeyMeetsHisDeletionWithoutADeadlock() throws Exception {
		long partner = member("Partnerka", "Manjeg", "F", true);
		long gone = member("Odlazeci", "Veceg", "M", true);
		aPair(gone, partner);

		Came came = raced(holdingTheTable("message"), () -> deletedByTheAdministration(gone),
				() -> aSaveOfResultsOver(partner, gone));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "locked both"));
		assertThat(stands(gone)).isFalse();
	}

	/**
	 * THE MIRROR OF THE CASE ABOVE, A WOMAN GOING (review of PR 953, S1): the administration deletes a woman whose
	 * partner, a man, has the smaller key, and the save of results over both arrives meanwhile. Every case above that
	 * has a partner deletes the man, so the half of the query that reads the pair by the woman's column
	 * ({@code p.woman_id = :gone}) was held by none of them.
	 */
	@Test
	void aSaveOverAWomanAndHerPartnerWithTheSmallerKeyMeetsHerDeletionWithoutADeadlock() throws Exception {
		long partner = member("Partner", "Manji", "M", true);
		long gone = member("Odlazeca", "Veca", "F", true);
		aPair(partner, gone);

		Came came = raced(holdingTheTable("message"), () -> deletedByTheAdministration(gone),
				() -> aSaveOfResultsOver(partner, gone));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "locked both"));
		assertThat(stands(gone)).isFalse();
	}

	/**
	 * A MEMBER WHO IS BOTH HIS PARTNER AND BROUGHT IN BY HIM IS HELD AT THE STRONGER OF THE TWO (review of PR 953, N2):
	 * {@code for no key update}, which the deletion's {@code set null} on the member needs, and not the {@code for key
	 * share} that the pair's message needs. The one row is read twice by the query that finds whom the going touches,
	 * and only the strongest of the two readings is taken.
	 */
	@Test
	void aPartnerWhoWasAlsoBroughtInIsHeldAtTheStrongerOfTheTwoHolds() throws Exception {
		long both = member("Partnerka", "Dovedena", "F", true);
		long gone = member("Odlazeci", "Dovodio", "M", true);
		aPair(gone, both);
		broughtIn(both, gone);

		ExecutorService thread = Executors.newSingleThreadExecutor();
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);

		try {
			Future<?> hold = holding(thread, gone, held, release);
			assertThat(held.await(30, TimeUnit.SECONDS)).isTrue();

			assertThat(whatIsLeftOf(both)).as("a partner who was also brought in").isEqualTo("key share");

			release.countDown();
			hold.get(30, TimeUnit.SECONDS);
		} finally {
			release.countDown();
			thread.shutdownNow();
		}
	}

	/** Every road that deletes a member, and how a case makes the man it deletes. */
	enum Road {
		THE_ADMINISTRATION, HIMSELF, A_REGISTRATION_DELETED, TWELVE_MONTHS_ON
	}

	private String deleting(Road road, long gone, String email) {
		return switch (road) {
			case THE_ADMINISTRATION -> deletedByTheAdministration(gone);
			case HIMSELF -> sent(delete("/api/me").with(csrf()).cookie(new Cookie(SessionCookie.NAME, sessionOf(email))));
			case A_REGISTRATION_DELETED -> sent(delete("/api/members/unnumbered/" + gone).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)));
			case TWELVE_MONTHS_ON -> "GONE " + new TransactionTemplate(transactions)
					.execute(status -> pastTheirKeeping.goes(gone, NOW.atZone(ZoneOffset.UTC)));
		};
	}

	/**
	 * EVERY ROAD TAKES NO MEMBER ROW BEFORE THE SMALLER KEY OF A MEMBER IT TOUCHES. A member he brought in has the
	 * smaller key and is held by the case; a save over the two is sent first and stops at him; the deletion is sent
	 * second. A road that took the man going first (each of the three that hold before they ask did, until
	 * 21.12.2026) stops at the smaller key holding the larger, and when the hold is let go the save takes the smaller
	 * and waits for the larger: a deadlock. Taken in order, the deletion holds nothing yet and waits its turn.
	 */
	@ParameterizedTest
	@EnumSource(Road.class)
	void everyRoadTakesNoRowBeforeTheSmallerKeyOfAMemberItTouches(Road road) throws Exception {
		long brought = member("Doveden", "Ranije", "M", true);
		long gone = member("Odlazeci", "Kasnije", "M", road == Road.THE_ADMINISTRATION);
		broughtIn(brought, gone);
		String email = "redosled-kljuceva-" + road.name().toLowerCase() + "@primer.rs";
		account(email, gone, "competitor", Instant.parse("2026-09-01T10:00:00Z"));

		Came came = raced(holdingTheRowOf(brought), () -> aSaveOfResultsOver(brought, gone),
				() -> deleting(road, gone, email));

		came.assertNoDeadlock();
		assertThat(came.first()).isEqualTo("locked both");
		assertThat(came.second()).isIn("HTTP 204", "GONE true");
		assertThat(stands(gone)).isFalse();
		assertThat(stands(brought)).isTrue();
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* S2: THE DELETION OF A REFERRER AND THE ACTIVATION OF A MEMBER HE BROUGHT IN                                  */
	/* ------------------------------------------------------------------------------------------------------------ */

	private String paid(long member) {
		return sent(post("/api/payments").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + member + ", \"received\": 4200.00, \"useTheBalance\": false,"
						+ " \"method\": \"ips\"}"));
	}

	private boolean rewarded(long member) {
		return db.sql("select count(*) from balance_entry where referred_competitor_id = ?").param(member)
				.query(Long.class).single() == 1;
	}

	/**
	 * S2 AS IT WAS MEASURED: the deletion of a referrer first, stopped at his account's session (the case holds its
	 * row, which {@code delete from account} cascades to), and a payment for the member he brought in behind it. Held
	 * the referrer alone, the deletion wrote the member's row only at its delete, while the payment, holding the
	 * member, waited for the referrer.
	 */
	@Test
	void theDeletionOfAReferrerFirstAndAPaymentForHisMemberBehindIt() throws Exception {
		long referrer = member("Preporucilac", "Prvi", "M", true);
		long brought = member("Doveden", "Placa", "M", false);
		broughtIn(brought, referrer);
		account("redosled-kljuceva-preporucilac@primer.rs", referrer, "competitor", NOW);
		sessionOf("redosled-kljuceva-preporucilac@primer.rs");

		Came came = raced(holding -> holding.sql("select id from account_session where account_id = (select id from"
						+ " account where competitor_id = ?) for update").param(referrer).query(Long.class).single(),
				() -> deletedByTheAdministration(referrer), () -> paid(brought));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 201"));
		assertThat(rewarded(brought)).as("the referrer was gone before the payment, so nobody is rewarded").isFalse();
	}

	/** Every door that activates a member and may write his referrer's reward. */
	enum Door {
		PAYMENTS, MEMBERSHIPS, THE_MEMBERS_PAYMENT, THE_MEMBERS_GRANT, THE_MEMBERS_CHANGE, HIS_OWN_BALANCE,
		THE_RELIABLE_LINES
	}

	private void before(Door door, long member, String email) throws Exception {
		switch (door) {
			case THE_MEMBERS_CHANGE -> db.sql("insert into membership (competitor_id, season, basis, decided_by,"
							+ " decided_by_name, decided_at) values (?, 2028, 'feeExempt', (select id from account where"
							+ " email = ?), 'Blagajnik Probni', timestamptz '2027-11-01 10:00:00+00')")
					.params(member, CASHIER).update();
			case HIS_OWN_BALANCE -> {
				account(email, member, "competitor", NOW);
				db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
								+ " recorded_by, recorded_by_name) values (?, 5000, 'RSD', 'overpayment', 2027, ?,"
								+ " (select id from account where email = ?), 'Blagajnik Probni')")
						.params(member, Timestamp.from(NOW.minusSeconds(86400)), CASHIER).update();
			}
			case THE_RELIABLE_LINES -> {
				byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
						.credit("AKTIVIRAN REDOSLEDOM, ULICA 1, BEOGRAD", "4200.00", "2028" + numberOf(member),
								"59000000000951100 (19000000000951100-1)")
						.bytes();
				MockHttpServletResponse taken = http.perform(multipart("/api/statements")
								.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
								.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
						.andReturn().getResponse();
				assertThat(taken.getStatus()).as(taken.getContentAsString()).isEqualTo(200);
			}
			default -> {
			}
		}
	}

	private String activated(Door door, long member, String email) {
		String number = numberOf(member);

		return switch (door) {
			case PAYMENTS -> paid(member);
			case MEMBERSHIPS -> sent(post("/api/memberships").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
					.contentType(MediaType.APPLICATION_JSON)
					.content("{\"competitorId\": " + member + ", \"ground\": \"feeExempt\"}"));
			case THE_MEMBERS_PAYMENT -> sent(post("/api/members/" + number + "/payment").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"received\": 4200, \"method\": \"ips\"}"));
			case THE_MEMBERS_GRANT -> sent(post("/api/members/" + number + "/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"basis\": \"feeExempt\", \"season\": 2028}"));
			case THE_MEMBERS_CHANGE -> sent(put("/api/members/" + number + "/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 4200, \"method\": \"ips\"}"));
			case HIS_OWN_BALANCE -> sent(post("/api/me/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, sessionOf(email))));
			case THE_RELIABLE_LINES -> confirmingTheReliableLine();
		};
	}

	private String confirmingTheReliableLine() {
		try {
			long line = db.sql("select l.id from bank_statement_line l join bank_statement s on s.id = l.statement_id"
					+ " where s.number = ?").param(STATEMENT).query(Long.class).single();
			MockHttpServletResponse answer = http.perform(post("/api/statements/lines/confirm-reliable").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
							.content("{\"lines\": [" + line + "]}"))
					.andReturn().getResponse();

			if (answer.getStatus() != 200) {
				return "HTTP " + answer.getStatus();
			}

			return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get(0).get("outcome").asString();
		} catch (Exception thrown) {
			return named(thrown);
		}
	}

	/**
	 * Where a door is stopped: after it holds the member and before it reaches the referrer where it held him until
	 * 21.12.2026. For six doors that is the season it writes (the case holds the table of memberships). The reliable
	 * lines take the line between the member and the booking, and the booking holds the referrer before it writes
	 * the season; stopped at the season, the door would already hold both, and a door that skipped its own hold of the
	 * referrer would pass (measured: the mutation that takes it out survived that stop). So it is stopped at the line.
	 */
	private Consumer<JdbcClient> stopFor(Door door) {
		if (door != Door.THE_RELIABLE_LINES) {
			return holdingTheTable("membership");
		}

		return holding -> holding.sql("select l.id from bank_statement_line l join bank_statement s on s.id ="
				+ " l.statement_id where s.number = ? for update of l").param(STATEMENT).query(Long.class).single();
	}

	/**
	 * S2 THE OTHER WAY ROUND, AT EVERY DOOR: the activation first, stopped after it holds the member ({@link
	 * #stopFor}), and the deletion of the referrer behind it. The referrer has the smaller key. An activation
	 * that held the member and took the referrer only when it wrote his reward held the member while the deletion,
	 * holding the referrer, waited to write the member's row. Taken in the order of the keys, the activation holds the
	 * referrer first, the deletion waits for it, and the reward is written before he goes.
	 */
	@ParameterizedTest
	@EnumSource(Door.class)
	void anActivationFirstAtEveryDoorAndTheDeletionOfTheOlderReferrerBehindIt(Door door) throws Exception {
		long referrer = member("Preporucilac", "Stariji", "M", true);
		long brought = member("Aktiviran", "Redosledom", "M", true);
		broughtIn(brought, referrer);
		String email = "redosled-kljuceva-vrata-" + door.name().toLowerCase().replace('_', '-') + "@primer.rs";
		before(door, brought, email);

		Came came = raced(stopFor(door), () -> activated(door, brought, email),
				() -> deletedByTheAdministration(referrer));

		came.assertNoDeadlock();
		assertThat(came.first()).as("the activation").isIn("HTTP 200", "HTTP 201", "booked");
		assertThat(came.second()).as("the deletion").isEqualTo("HTTP 204");
		assertThat(rewarded(brought)).as("the reward was written before the referrer went").isTrue();
		assertThat(stands(referrer)).isFalse();
	}

	/**
	 * A REFERRER WITH THE LARGER KEY IS HELD AFTER HIS MEMBER, which is the order of the keys too. The case holds the
	 * referrer; a payment for his member is sent first and stops at him, holding the member; the deletion of the
	 * referrer is sent second and stops at the member, the smaller key, holding nothing. Held before the member, the
	 * referrer would be the first row the payment waits for and the member the first the deletion takes: a deadlock.
	 */
	@Test
	void aReferrerWithTheLargerKeyIsHeldAfterHisMember() throws Exception {
		long brought = member("Doveden", "Stariji", "M", false);
		long referrer = member("Preporucilac", "Mladji", "M", true);
		broughtIn(brought, referrer);

		Came came = raced(holdingTheRowOf(referrer), () -> paid(brought), () -> deletedByTheAdministration(referrer));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 201", "HTTP 204"));
		assertThat(rewarded(brought)).isTrue();
	}

	/**
	 * A REWARD THAT FALLS TO NOUGHT WHILE AN ACTIVATION WAITS FOR A REFERRER WITH THE LARGER KEY IS NOT WRITTEN. Such a
	 * referrer is held where {@link BalanceBook#aReferralWasActivated} holds him, after the member, so that is where the
	 * activation waits, and the worth it asks once he is granted is the one that decides the line. The administrator
	 * holds him and sets the price {@code referral} to nought in the same transaction; the grant reads a reward, stops
	 * behind the hold, and when the administrator commits asks again and writes nothing. (With the referrer the older
	 * row the activation waits earlier, at {@link BalanceBook#holdTheOlderReferrerFirst}, and
	 * {@code AReferrerIsHeldWhileHisRewardIsWorkedOutTest} measures that order.)
	 */
	@Test
	void aRewardThatFallsToNoughtWhileAnActivationWaitsForAReferrerWithTheLargerKeyIsNotWritten() throws Exception {
		long brought = member("Doveden", "Bez Nagrade", "M", false);
		long referrer = member("Preporucilac", "Bez Nagrade", "M", true);
		broughtIn(brought, referrer);
		List<java.math.BigDecimal> was = db.sql("select eur, rsd from price_row where key = 'referral'")
				.query((row, i) -> List.of(row.getBigDecimal(1), row.getBigDecimal(2))).single();

		try {
			Came came = raced(holding -> {
						holding.sql("select id from competitor where id = ? for update").param(referrer)
								.query(Long.class).single();
						holding.sql("update price_row set eur = 0, rsd = 0 where key = 'referral'").update();
					},
					() -> sent(post("/api/memberships").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
							.contentType(MediaType.APPLICATION_JSON)
							.content("{\"competitorId\": " + brought + ", \"ground\": \"feeExempt\"}")),
					() -> aSaveOfResultsOver(brought, referrer));

			came.assertNoDeadlock();
			assertThat(came).isEqualTo(new Came("HTTP 201", "locked both"));
			assertThat(rewarded(brought)).as("a reward worked out before the hold was written after it").isFalse();
		} finally {
			db.sql("update price_row set eur = ?, rsd = ? where key = 'referral'").params(was.get(0), was.get(1))
					.update();
		}
	}
}
