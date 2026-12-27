package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.statement.ASyntheticStatement;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mail.MailException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockPart;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import javax.sql.DataSource;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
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
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
 * {@link BalanceBook#holdHisAccountAndTheOlderReferrerFirst}).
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

	@DynamicPropertySource
	static void picturesOfThisFile(DynamicPropertyRegistry registry) throws IOException {
		String folder = Files.createTempDirectory("red-kljuceva-").toString();
		registry.add("btl.photos.folder", () -> folder);
	}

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

	@Autowired
	private ASeasonBegins aSeasonBegins;

	private final List<Long> made = new ArrayList<>();

	private final List<String> emails = new ArrayList<>();

	private final List<Long> teams = new ArrayList<>();

	private final List<String> events = new ArrayList<>();

	private int issued;

	private String cookie;

	@Autowired
	private TheLetterAfterTheAddress letters;

	@BeforeEach
	void aCashierOverTheMembers() {
		made.clear();
		emails.clear();
		teams.clear();
		events.clear();
		account(CASHIER, null, "moderator", NOW);

		for (String right : List.of(CompetitorApi.OVER_THE_MEMBERS, TeamApi.OVER_THE_TEAMS, EventWriteApi.OVER_THE_EVENTS)) {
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

		db.sql("delete from season_frozen where season = 2027").update();

		for (long team : teams) {
			db.sql("delete from verification where team_id = ?").param(team).update();
			db.sql("delete from team where id = ?").param(team).update();
		}

		for (long man : made) {
			db.sql("delete from team where founder_id = ?").param(man).update();
			db.sql("delete from result where competitor_id = ?").param(man).update();
			db.sql("delete from verification where competitor_id = ?").param(man).update();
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

		for (String slug : events) {
			db.sql("delete from btl_event where slug = ?").param(slug).update();
		}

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

	/**
	 * A WRITER THAT HOLDS BOTH AS HARD AS A MEMBER CAN BE HELD, in the order of their keys and in one statement, in a
	 * transaction of its own. The save of a league's results was this writer until 23.12.2026 and holds them {@code for
	 * no key update} since. It stands here for the rule and not for a route: whoever takes two members takes the
	 * smaller key first, and a road that does not is caught by the hardest holder there can be.
	 */
	private String aWriterThatHoldsForUpdate(long... these) {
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
				() -> aWriterThatHoldsForUpdate(partner, gone));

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
				() -> aWriterThatHoldsForUpdate(partner, gone));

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

	/**
	 * S1 WITH THE SAVE ITSELF AND NOT A WRITER LIKE IT, IN BOTH ORDERS AND WITH EITHER KEY THE SMALLER: the
	 * administration deletes the half of a pair, and the league saves the results of the two at a race. The deletion
	 * first, and the save finds that one of its rows names nobody: a row the portal has a reason for, and nothing of the
	 * save is written. The save read his key before it held him and wrote his result by it, which was a 500 on
	 * {@code result_competitor_fk}. The save first, and both go through: he goes with his result, and hers stands.
	 */
	@ParameterizedTest
	@CsvSource({"true,THE_ONE_WHO_GOES", "true,THE_OTHER", "false,THE_ONE_WHO_GOES", "false,THE_OTHER"})
	void theDeletionOfHalfOfAPairAndTheSaveOfTheResultsOfBoth(boolean theDeletionFirst, TheOlder older) throws Exception {
		long[] two = twoHalves(older, "M");
		paired(two[0], two[1]);
		String goes = numberOf(two[0]);
		String stays = numberOf(two[1]);
		long race = aRace("red-kljuceva-brisanje-i-upis-" + theDeletionFirst + "-" + older.ordinal());
		Callable<String> deletes = () -> deletedByTheAdministration(two[0]);
		Callable<String> saves = () -> {
			try {
				MockHttpServletResponse answer = http.perform(post("/api/races/" + race + "/results").with(csrf())
								.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
								.content("{\"rows\": [{\"memberNumber\": \"" + stays + "\", \"seconds\": 3600},"
										+ " {\"memberNumber\": \"" + goes + "\", \"seconds\": 3700}]}"))
						.andReturn().getResponse();

				return "HTTP " + answer.getStatus() + " " + mapper.readTree(answer.getContentAsString()).path("rows");
			} catch (Exception thrown) {
				return named(thrown);
			}
		};

		Came came = raced(holdingTheTable("message"), theDeletionFirst ? deletes : saves,
				theDeletionFirst ? saves : deletes);

		came.assertNoDeadlock();
		assertThat(stands(two[0])).isFalse();
		assertThat(db.sql("select count(*) from result where race_id = ? and competitor_id is distinct from ?")
				.params(race, two[1]).query(Long.class).single()).as("a result of nobody was left").isZero();

		if (theDeletionFirst) {
			assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 400 [{\"row\":1,\"reason\":\""
					+ ResultsByTheLeagueApi.THE_MEMBER_IS_NOT_KNOWN + "\"}]"));
			assertThat(resultsOf(two[1])).as("half of a refused save was left").isEmpty();
			assertThat(told(two[1])).containsExactly(PairWriteApi.THE_PAIR_IS_BROKEN);
		} else {
			assertThat(came.first()).startsWith("HTTP 201");
			assertThat(came.second()).isEqualTo("HTTP 204");
			assertThat(resultsOf(two[1])).hasSize(1);
			assertThat(told(two[1])).as("of her result, and then of her pair").hasSize(2)
					.endsWith(PairWriteApi.THE_PAIR_IS_BROKEN);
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

		Came came = raced(holdingTheRowOf(brought), () -> aWriterThatHoldsForUpdate(brought, gone),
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

	/**
	 * S2 IN BOTH ORDERS AND WITH EITHER KEY THE SMALLER, AND WHAT IS LEFT OF THE BOOK. The deletion of the referrer first:
	 * the payment behind it goes through and nobody is rewarded. The payment first: the reward is written, the deletion
	 * behind it goes through, and the line stays in the book with its amount and its reason and names no member any more.
	 * Either way the member he brought in has his season and his payment, and no longer names who brought him in.
	 */
	@ParameterizedTest
	@CsvSource({"true,true", "true,false", "false,true", "false,false"})
	void theDeletionOfAReferrerAndAPaymentForHisMemberAndTheBookTheyLeave(boolean theDeletionFirst,
			boolean theReferrerIsTheOlder) throws Exception {
		long one = member("Preporuka", "Starija", "M", true);
		long other = member("Preporuka", "Mladja", "M", true);
		long referrer = theReferrerIsTheOlder ? one : other;
		long brought = theReferrerIsTheOlder ? other : one;
		broughtIn(brought, referrer);
		String email = "redosled-kljuceva-knjiga@primer.rs";
		account(email, referrer, "competitor", NOW);
		sessionOf(email);
		Consumer<JdbcClient> stop = theDeletionFirst ? holdingTheSessionOf(referrer)
				: theReferrerIsTheOlder ? holdingTheTable("membership") : holdingTheRowOf(referrer);
		Callable<String> deletes = () -> deletedByTheAdministration(referrer);
		Callable<String> pays = () -> paid(brought);

		Came came = raced(stop, theDeletionFirst ? deletes : pays, theDeletionFirst ? pays : deletes);

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(theDeletionFirst ? new Came("HTTP 204", "HTTP 201")
				: new Came("HTTP 201", "HTTP 204"));
		assertThat(stands(referrer)).isFalse();
		assertThat(db.sql("select concat_ws(' ', competitor_id, amount, currency, reason) from balance_entry"
						+ " where referred_competitor_id = ?").param(brought).query(String.class).list())
				.as("the reward").isEqualTo(theDeletionFirst ? List.of() : List.of("600.00 RSD referral"));
		assertThat(db.sql("select concat_ws(' ', m.season, m.basis, p.amount, p.currency, c.referred_by) from membership m"
						+ " join payment p on p.id = m.payment_id join competitor c on c.id = m.competitor_id"
						+ " where m.competitor_id = ?").param(brought).query(String.class).list())
				.as("his season and his payment").containsExactly("2028 payment 4200.00 RSD");
	}

	/** Every door that activates a member and may write his referrer's reward. */
	enum Door {
		PAYMENTS, MEMBERSHIPS, THE_MEMBERS_GRANT, THE_MEMBERS_CHANGE, HIS_OWN_BALANCE,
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
			case THE_MEMBERS_GRANT -> sent(post("/api/members/" + number + "/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"basis\": \"feeExempt\", \"season\": 2028}"));
			case THE_MEMBERS_CHANGE -> sent(put("/api/members/" + number + "/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 4200, \"method\": \"ips\"}"));
			case HIS_OWN_BALANCE -> sent(post("/api/me/membership").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, sessionOf(email)))
					.contentType(MediaType.APPLICATION_JSON).content(TheFeeHeSaw.body("4200", "RSD")));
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
	 * 21.12.2026. For five doors that is the season it writes (the case holds the table of memberships). The reliable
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
	 * row the activation waits earlier, at {@link BalanceBook#holdHisAccountAndTheOlderReferrerFirst}, and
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
					() -> aWriterThatHoldsForUpdate(brought, referrer));

			came.assertNoDeadlock();
			assertThat(came).isEqualTo(new Came("HTTP 201", "locked both"));
			assertThat(rewarded(brought)).as("a reward worked out before the hold was written after it").isFalse();
		} finally {
			db.sql("update price_row set eur = ?, rsd = ? where key = 'referral'").params(was.get(0), was.get(1))
					.update();
		}
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* THE ACCOUNT BEFORE ITS MEMBER: AN ACTIVATION AND THE DELETION OF THE SAME MEMBER (finding S2 of PR 953)       */
	/* ------------------------------------------------------------------------------------------------------------ */

	/** An account whose address nobody confirmed, which is the one an activation confirms and so writes. */
	private void unconfirmed(String email, long member) {
		account(email, member, "competitor", Instant.parse("2026-09-01T10:00:00Z"));
		db.sql("update account set email_confirmed_at = null where email = ?").param(email).update();
	}

	/**
	 * Where a door is stopped once it holds the member and before it reaches his account for the first time. His own
	 * activation reaches it at the line of his book, which names his account, and every other door at the
	 * confirmation of his address, after the season.
	 */
	private Consumer<JdbcClient> stopBeforeTheAccount(Door door) {
		return door == Door.HIS_OWN_BALANCE ? holdingTheTable("balance_entry") : stopFor(door);
	}

	/**
	 * EVERY DOOR THAT ACTIVATES HOLDS HIS ACCOUNT BEFORE HIS ROW, as every deletion does. The activation is sent first
	 * and stopped after it holds the member; the administration's deletion of the same member is sent second. An
	 * activation that reached the account only when it wrote about it waited for the deletion, which held the account
	 * and waited for the member: {@code deadlock detected} at every door here, before the account was held first. Held
	 * first, the deletion waits at the account holding nothing.
	 */
	@ParameterizedTest
	@EnumSource(Door.class)
	void anActivationFirstAtEveryDoorAndTheDeletionOfTheSameMemberBehindIt(Door door) throws Exception {
		long member = member("Aktiviran", "Pa Obrisan", "M", true);
		String email = "nalog-pa-clan-vrata-" + door.name().toLowerCase().replace('_', '-') + "@primer.rs";
		before(door, member, email);

		if (door != Door.HIS_OWN_BALANCE) {
			unconfirmed(email, member);
		}

		Came came = raced(stopBeforeTheAccount(door), () -> activated(door, member, email),
				() -> deletedByTheAdministration(member));

		came.assertNoDeadlock();
		assertThat(came.first()).as("the activation").isIn("HTTP 200", "HTTP 201", "booked");
		assertThat(came.second()).as("the deletion").isEqualTo("HTTP 204");
		assertThat(stands(member)).isFalse();
	}

	/**
	 * AND EVERY ROAD THAT DELETES MEETS AN ACTIVATION THE SAME WAY. A registration with no number lets himself in from
	 * his balance, and each road asks for him meanwhile. The administration deletes him all the same; the other three
	 * delete only one who never became a member, and asked under the holds they find that he did.
	 */
	@ParameterizedTest
	@EnumSource(Road.class)
	void anActivationFirstAndEveryRoadThatDeletesBehindIt(Road road) throws Exception {
		long member = member("Aktiviran", "Sam", "M", road == Road.THE_ADMINISTRATION);
		String email = "nalog-pa-clan-put-" + road.name().toLowerCase().replace('_', '-') + "@primer.rs";
		before(Door.HIS_OWN_BALANCE, member, email);

		Came came = raced(stopBeforeTheAccount(Door.HIS_OWN_BALANCE),
				() -> sent(post("/api/me/membership").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf(email)))
						.contentType(MediaType.APPLICATION_JSON).content(TheFeeHeSaw.body("4200", "RSD"))),
				() -> deleting(road, member, email));

		came.assertNoDeadlock();
		assertThat(came.first()).as("the activation").isEqualTo("HTTP 201");
		assertThat(came.second()).as("the deletion").isEqualTo(switch (road) {
			case THE_ADMINISTRATION -> "HTTP 204";
			case HIMSELF, A_REGISTRATION_DELETED -> "HTTP 404";
			case TWELVE_MONTHS_ON -> "GONE false";
		});
		assertThat(stands(member)).isEqualTo(road != Road.THE_ADMINISTRATION);
	}

	/**
	 * THE ACCOUNT IS HELD {@code for no key update} AND NOT {@code for update}: a row that only names the account (a
	 * session, a line of a book) takes {@code FOR KEY SHARE} on it, and an activation does not wait for one. The case
	 * holds the account so and the payment of a member whose address nobody confirmed is answered while it is held.
	 */
	@Test
	void anActivationDoesNotWaitForARowThatOnlyNamesTheAccount() throws Exception {
		long member = member("Aktiviran", "Uz Sesiju", "M", true);
		unconfirmed("nalog-samo-imenovan@primer.rs", member);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction naming = new AHeldTransaction(pool)) {
			naming.db().sql("select id from account where competitor_id = ? for key share").param(member)
					.query(Long.class).single();
			Future<String> payment = one.submit(() -> paid(member));
			Instant deadline = Instant.now().plusSeconds(20);

			while (!payment.isDone() && naming.behind() == 0 && Instant.now().isBefore(deadline)) {
				Thread.sleep(20);
			}

			assertThat(naming.behind()).as("the payment waits for a row that only names the account").isZero();
			assertThat(payment.get(20, TimeUnit.SECONDS)).isEqualTo("HTTP 201");
		} finally {
			one.shutdownNow();
		}

		assertThat(db.sql("select email_confirmed_at is not null from account where competitor_id = ?").param(member)
				.query(Boolean.class).single()).as("the activation confirmed his address").isTrue();
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* BOTH HALVES BEFORE THEIR PAIR (finding S3 of PR 953)                                                          */
	/* ------------------------------------------------------------------------------------------------------------ */

	/** A member of 2028, freed of the fee, so a pair of his holds and he may answer for it. */
	private void holds2028(long member) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by, decided_by_name, decided_at)"
						+ " values (?, 2028, 'feeExempt', (select id from account where email = ?), 'Blagajnik Probni',"
						+ " timestamptz '2027-11-01 10:00:00+00')")
				.params(member, CASHIER).update();
	}

	private List<String> told(long member) {
		return db.sql("select subject from message where to_id = ? order by id").param(member).query(String.class).list();
	}

	private long pairsOf(long member) {
		return db.sql("select count(*) from racing_pair where man_id = ? or woman_id = ?").params(member, member)
				.query(Long.class).single();
	}

	/** Which of the two has the smaller key: the half that goes, or the other one. */
	enum TheOlder {
		THE_ONE_WHO_GOES, THE_OTHER
	}

	/** The man and the woman of a case, inserted in the order the case asks for: {@code [the one who goes, the other]}. */
	private long[] twoHalves(TheOlder older, String goes) {
		String stays = "M".equals(goes) ? "F" : "M";

		if (older == TheOlder.THE_ONE_WHO_GOES) {
			long gone = member("Odlazi", "Iz Para", goes, true);

			return new long[] {gone, member("Ostaje", "Bez Para", stays, true)};
		}

		long other = member("Ostaje", "Bez Para", stays, true);

		return new long[] {member("Odlazi", "Iz Para", goes, true), other};
	}

	private void paired(long one, long other) {
		boolean theFirstIsTheMan = "M".equals(db.sql("select gender from competitor where id = ?").param(one)
				.query(String.class).single());
		aPair(theFirstIsTheMan ? one : other, theFirstIsTheMan ? other : one);
	}

	/**
	 * „RASKINI” AND THE DELETION OF THE OTHER HALF. The one who stays breaks the pair up and is stopped at the message
	 * to the other half; the administration deletes that other half meanwhile. A break-up that deleted the pair and only
	 * then named him held the pair while the deletion, holding him, waited to delete it: {@code deadlock detected},
	 * whichever key is the smaller. With both halves held before the pair, the deletion waits its turn.
	 */
	@ParameterizedTest
	@CsvSource({"THE_ONE_WHO_GOES,M", "THE_ONE_WHO_GOES,F", "THE_OTHER,M", "THE_OTHER,F"})
	void aBreakUpFirstAndTheDeletionOfTheOtherHalfBehindIt(TheOlder older, String goes) throws Exception {
		long[] two = twoHalves(older, goes);
		String email = "raskid-" + older.name().toLowerCase().replace('_', '-') + "-" + goes.toLowerCase()
				+ "@primer.rs";
		paired(two[0], two[1]);
		holds2028(two[0]);
		holds2028(two[1]);
		account(email, two[1], "competitor", NOW);
		long pair = db.sql("select id from racing_pair where man_id in (?, ?)").params(two[0], two[1])
				.query(Long.class).single();

		Came came = raced(holdingTheTable("message"),
				() -> sent(delete("/api/pairs/" + pair).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf(email)))),
				() -> deletedByTheAdministration(two[0]));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 204"));
		assertThat(pairsOf(two[1])).isZero();
		assertThat(told(two[1])).as("the one who broke it up is not told of it by the deletion").isEmpty();
	}

	/**
	 * THE DELETION FIRST, AND „RASKINI” BEHIND IT, finds no pair: the deletion took it, and told the one who stays. The
	 * answer is that of a pair that is not there, and nobody is told twice.
	 */
	@Test
	void theDeletionOfTheOtherHalfFirstAndABreakUpBehindIt() throws Exception {
		long[] two = twoHalves(TheOlder.THE_ONE_WHO_GOES, "M");
		paired(two[0], two[1]);
		holds2028(two[0]);
		holds2028(two[1]);
		account("raskid-posle-brisanja@primer.rs", two[1], "competitor", NOW);
		long pair = db.sql("select id from racing_pair where man_id = ?").param(two[0]).query(Long.class).single();

		Came came = raced(holdingTheTable("message"), () -> deletedByTheAdministration(two[0]),
				() -> sent(delete("/api/pairs/" + pair).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("raskid-posle-brisanja@primer.rs")))));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 404"));
		assertThat(told(two[1])).containsExactly(PairWriteApi.THE_PAIR_IS_BROKEN);
	}

	/**
	 * „PRIHVATI” TAKES EACH OF THE TWO OUT OF THE PAIR HE WAS IN, and the half each of them leaves is the other member
	 * of a pair that goes. The answer is stopped at the message to him, and the administration deletes him meanwhile.
	 * Both sides of the new pair and both orders of the keys.
	 */
	@ParameterizedTest
	@CsvSource({"THE_ONE_WHO_GOES,M", "THE_ONE_WHO_GOES,F", "THE_OTHER,M", "THE_OTHER,F"})
	void anAcceptedInvitationFirstAndTheDeletionOfTheHalfItLeavesBehindIt(TheOlder older, String goes)
			throws Exception {
		long[] two = twoHalves(older, goes);
		long asker = member("Poziva", "U Par", goes, true);
		String email = "prihvata-" + older.name().toLowerCase().replace('_', '-') + "-" + goes.toLowerCase()
				+ "@primer.rs";
		paired(two[0], two[1]);

		for (long one : new long[] {two[0], two[1], asker}) {
			holds2028(one);
		}

		account(email, two[1], "competitor", NOW);
		long question = db.sql("insert into pair_invite (from_id, to_id) values (?, ?) returning id")
				.params(asker, two[1]).query(Long.class).single();

		Came came = raced(holdingTheTable("message"),
				() -> sent(put("/api/pairs/" + question).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf(email)))
						.contentType(MediaType.APPLICATION_JSON).content("{\"accepted\": true}")),
				() -> deletedByTheAdministration(two[0]));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
		assertThat(pairsOf(asker)).as("the new pair stands").isEqualTo(1);
		assertThat(pairsOf(two[1])).isEqualTo(1);
	}

	/**
	 * A SEASON CANCELLED AFTER IT BEGAN takes its member out of his pair and tells the other half. The cancellation is
	 * stopped at that message and the administration deletes the other half meanwhile. The cancellation holds its
	 * member from the start, so where his key is the smaller the deletion stops at him; where the other half's is, she
	 * has to be held before him.
	 */
	@ParameterizedTest
	@EnumSource(TheOlder.class)
	void aCancellationFirstAndTheDeletionOfTheOtherHalfBehindIt(TheOlder older) throws Exception {
		long[] two = twoHalves(older, "F");
		paired(two[0], two[1]);
		holds2028(two[0]);
		holds2028(two[1]);
		db.sql("insert into season_frozen (season, frozen_at) values (2027, ?)").param(Timestamp.from(NOW)).update();

		try {
			Came came = raced(holdingTheTable("message"),
					() -> sent(delete("/api/members/" + numberOf(two[1]) + "/membership").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
							.content("{\"basis\": \"feeExempt\", \"season\": 2028, \"reason\": \"recordingError\"}")),
					() -> deletedByTheAdministration(two[0]));

			came.assertNoDeadlock();
			assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
			assertThat(pairsOf(two[1])).isZero();
		} finally {
			db.sql("delete from season_frozen where season = 2027").update();
		}
	}

	/**
	 * AND THE OTHER HALF IS HELD BEFORE THE MEMBER HIMSELF WHERE HER KEY IS THE SMALLER. The case holds HIS row, so the
	 * cancellation stops while it takes its members, and the deletion of the other half comes meanwhile and takes her
	 * and then waits for him. A cancellation that takes him first, or that leaves her for the moment she is told, holds
	 * him and asks for her once the case lets go. The case above cannot see either: its cancellation is stopped after
	 * it has both of them.
	 */
	@Test
	void aCancellationStoppedWhileItTakesItsMembersAndTheDeletionOfTheOlderHalfBehindIt() throws Exception {
		long[] two = twoHalves(TheOlder.THE_ONE_WHO_GOES, "F");
		paired(two[0], two[1]);
		holds2028(two[0]);
		holds2028(two[1]);
		db.sql("insert into season_frozen (season, frozen_at) values (2027, ?)").param(Timestamp.from(NOW)).update();

		try {
			Came came = raced(holdingTheRowOf(two[1]),
					() -> sent(delete("/api/members/" + numberOf(two[1]) + "/membership").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
							.content("{\"basis\": \"feeExempt\", \"season\": 2028, \"reason\": \"recordingError\"}")),
					() -> deletedByTheAdministration(two[0]));

			came.assertNoDeadlock();
			assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
			assertThat(pairsOf(two[1])).isZero();
		} finally {
			db.sql("delete from season_frozen where season = 2027").update();
		}
	}

	/**
	 * THE TURN OF THE YEAR takes a member who did not renew out of his pair and tells the other half. The turn is stopped
	 * at that message and the administration deletes the other half meanwhile. The turn is taken back at the end, so
	 * nobody else of this database leaves a team by it.
	 */
	@ParameterizedTest
	@EnumSource(TheOlder.class)
	void theTurnOfTheYearFirstAndTheDeletionOfTheOtherHalfBehindIt(TheOlder older) throws Exception {
		long[] two = twoHalves(older, "F");
		paired(two[0], two[1]);
		holds2028(two[0]);

		Came came = raced(holdingTheTable("message"), () -> {
			try {
				new TransactionTemplate(transactions).executeWithoutResult(turning -> {
					aSeasonBegins.begin(2028);
					turning.setRollbackOnly();
				});

				return "TURNED";
			} catch (Exception thrown) {
				return named(thrown);
			}
		}, () -> deletedByTheAdministration(two[0]));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("TURNED", "HTTP 204"));
	}

	/**
	 * AN ANSWER THAT WAITED READS AGAIN WHOM IT NAMES. The one who asked is put into a pair with somebody else while
	 * the answer waits for a member, so she is left behind by a pair the first reading did not see. The answer takes its
	 * holds again with her among them, breaks that pair and tells her, and her deletion, which comes while the answer
	 * is stopped at that message, waits for it.
	 */
	@Test
	void aPairMadeWhileAnAcceptedInvitationWaitsIsHeldAsWell() throws Exception {
		long leftBehind = member("Ostavljena", "U Poslednjem Casu", "F", true);
		long asker = member("Poziva", "Uz Novi Par", "M", true);
		long answers = member("Prihvata", "Uz Novi Par", "F", true);

		for (long one : new long[] {leftBehind, asker, answers}) {
			holds2028(one);
		}

		account("prihvata-uz-novi-par@primer.rs", answers, "competitor", NOW);
		long question = db.sql("insert into pair_invite (from_id, to_id) values (?, ?) returning id")
				.params(asker, answers).query(Long.class).single();
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();

		try (AHeldTransaction beforeHer = new AHeldTransaction(pool); AHeldTransaction atTheMessage =
				new AHeldTransaction(pool)) {
			holdingTheRowOf(answers).accept(beforeHer.db());
			holdingTheTable("message").accept(atTheMessage.db());
			Future<String> answer = two.submit(() -> sent(put("/api/pairs/" + question).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, sessionOf("prihvata-uz-novi-par@primer.rs")))
					.contentType(MediaType.APPLICATION_JSON).content("{\"accepted\": true}")));
			submitted.add(answer);
			beforeHer.untilBehind(1, submitted);
			beforeHer.db().sql("insert into racing_pair (season, man_id, woman_id) values (2028, ?, ?)")
					.params(asker, leftBehind).update();
			beforeHer.commit();
			atTheMessage.untilBehind(1, submitted);

			Future<String> deletion = two.submit(() -> deletedByTheAdministration(leftBehind));
			submitted.add(deletion);
			atTheMessage.untilBehind(2, submitted);
			atTheMessage.commit();

			Came came = new Came(answer.get(60, TimeUnit.SECONDS), deletion.get(60, TimeUnit.SECONDS));
			came.assertNoDeadlock();
			assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
		} finally {
			two.shutdownNow();
		}

		assertThat(db.sql("select woman_id from racing_pair where man_id = ?").param(asker).query(Long.class).list())
				.containsExactly(answers);
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* A LINE THAT NAMES ANOTHER MAN BY THE TIME ITS MAN IS HELD (finding N4 of PR 953)                              */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * A line with no reference is about the member whose name the payer carries. Its confirmation waits for him, and
	 * meanwhile the name goes from him to another member, who has the smaller key, so the line is about her. The
	 * confirmation is then stopped at the line, and the administration deletes her; she and the first one are a pair,
	 * so the deletion holds her and waits for him. A confirmation that kept him and then reached for her closed the
	 * cycle. It takes its holds again from the start instead, and her line is booked or waits for a person, by who came
	 * first.
	 */
	@Test
	void aLineThatNamesAnotherManOnceItsManIsHeldIsHeldAgainFromTheStart() throws Exception {
		long her = member("Druga", "Sasvim", "F", true);
		long him = member("Uplatilac", "Bezbrojnik", "M", true);
		aPair(him, her);
		byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
				.credit("UPLATILAC BEZBROJNIK, ULICA 1, BEOGRAD", "4200.00", null,
						"59000000000951200 (19000000000951200-1)")
				.bytes();
		assertThat(http.perform(multipart("/api/statements")
						.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
						.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse().getStatus()).isEqualTo(200);
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();

		try (AHeldTransaction renaming = new AHeldTransaction(pool); AHeldTransaction atTheLine =
				new AHeldTransaction(pool)) {
			holdingTheRowOf(him).accept(renaming.db());
			stopFor(Door.THE_RELIABLE_LINES).accept(atTheLine.db());
			Future<String> confirmation = two.submit(this::confirmingTheReliableLine);
			submitted.add(confirmation);
			renaming.untilBehind(1, submitted);
			renaming.db().sql("update competitor set first_name = 'Preimenovan' where id = ?").param(him).update();
			renaming.db().sql("update competitor set first_name = 'Uplatilac', last_name = 'Bezbrojnik' where id = ?")
					.param(her).update();
			renaming.commit();
			atTheLine.untilBehind(1, submitted);

			Future<String> deletion = two.submit(() -> deletedByTheAdministration(her));
			submitted.add(deletion);
			atTheLine.untilBehind(2, submitted);
			atTheLine.commit();

			Came came = new Came(confirmation.get(60, TimeUnit.SECONDS), deletion.get(60, TimeUnit.SECONDS));
			came.assertNoDeadlock();
			assertThat(came.first()).isIn("booked", "notReliable");
			assertThat(came.second()).isEqualTo("HTTP 204");
		} finally {
			two.shutdownNow();
		}

		assertThat(db.sql("select count(*) from payment where competitor_id = ?").param(him).query(Long.class).single())
				.as("nothing is booked for the one the line stopped naming").isZero();
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* THE ORDER OF THE TWO HALVES THEMSELVES (finding S1 of the review of PR 975)                                    */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * „RASKINI” TAKES THE TWO HALVES IN THE ORDER OF THEIR KEYS. The case holds the row of the smaller key; a writer
	 * that holds both {@code for update} in the order of the keys queues for it first, and the break-up second. A
	 * break-up that took the larger key first would hold it while it waited, and the writer would come for it next.
	 */
	@Test
	void aBreakUpTakesTheTwoHalvesInTheOrderOfTheirKeys() throws Exception {
		long[] two = twoHalves(TheOlder.THE_ONE_WHO_GOES, "M");
		paired(two[0], two[1]);
		holds2028(two[0]);
		holds2028(two[1]);
		account("raskid-po-redu@primer.rs", two[1], "competitor", NOW);
		long pair = db.sql("select id from racing_pair where man_id = ?").param(two[0]).query(Long.class).single();

		Came came = raced(holdingTheRowOf(two[0]), () -> aWriterThatHoldsForUpdate(two[0], two[1]),
				() -> sent(delete("/api/pairs/" + pair).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("raskid-po-redu@primer.rs")))));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("locked both", "HTTP 204"));
	}

	/** „PRIHVATI” THE SAME: the one who asked and the one who answers, in the order of their keys. */
	@Test
	void anAcceptedInvitationTakesTheTwoItNamesInTheOrderOfTheirKeys() throws Exception {
		long asker = member("Poziva", "Po Redu", "M", true);
		long answers = member("Prihvata", "Po Redu", "F", true);
		holds2028(asker);
		holds2028(answers);
		account("prihvata-po-redu@primer.rs", answers, "competitor", NOW);
		long question = db.sql("insert into pair_invite (from_id, to_id) values (?, ?) returning id")
				.params(asker, answers).query(Long.class).single();

		Came came = raced(holdingTheRowOf(asker), () -> aWriterThatHoldsForUpdate(asker, answers),
				() -> sent(put("/api/pairs/" + question).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("prihvata-po-redu@primer.rs")))
						.contentType(MediaType.APPLICATION_JSON).content("{\"accepted\": true}")));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("locked both", "HTTP 200"));
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* A SAVE OF RESULTS WAITS FOR NOBODY WHO ONLY NAMES ITS MEMBERS (findings S2 and N2 of the review of PR 975)    */
	/* ------------------------------------------------------------------------------------------------------------ */

	/** A race of 2026 in the calendar, which takes a result of anybody who has a number. */
	private long aRace(String slug) {
		return aRace(slug, LocalDate.of(2026, 5, 1));
	}

	private long aRace(String slug, LocalDate day) {
		events.add(slug);

		long event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, 'Trka reda kljuceva', ?, (select id from place where rank = 1),"
						+ " 'race', false, '', '') returning id")
				.params(slug, day).query(Long.class).single();

		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Desetka reda kljuceva', false, ?, 'length', 0, 10.00,"
						+ " 50, 50) returning id")
				.params(event, day).query(Long.class).single();
	}

	private void holds2027(long member) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by, decided_by_name, decided_at)"
						+ " values (?, 2027, 'feeExempt', (select id from account where email = ?), 'Blagajnik Probni',"
						+ " timestamptz '2027-01-01 10:00:00+00')")
				.params(member, CASHIER).update();
	}

	/**
	 * A RUN HE IS SENDING IN THIS INSTANT IS WAITED FOR, AND THE SAVE THEN REFUSES HIS ROW (PDL P9, 18.10.2026): the
	 * run is stopped with his row in its hand, before it is written, and is not there to be read yet. The save asks for his row at
	 * the strength the run holds it at. Let through, it would have read that nothing of his waits and written a result
	 * beside the run that waits for a moderator.
	 *
	 * <p>And the run then names the race the save holds: a save that held it any harder than it needs would wait for him
	 * while he waits for it.
	 */
	@Test
	void aRunHeIsSendingInFirstAndASaveOfHisResultOnThatRaceBehindIt() throws Exception {
		long he = member("Salje", "Rezultat", "M", true);
		long race = aRace("red-kljuceva-slanje-rezultata", LocalDate.of(2027, 5, 1));
		holds2027(he);
		holds2028(he);
		account("salje-rezultat@primer.rs", he, "competitor", NOW);

		Came came = raced(holdingTheTable("result_submission"),
				() -> sent(post("/api/results").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("salje-rezultat@primer.rs")))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"raceId\": " + race + ", \"seconds\": 3600, \"link\": \"https://primer.rs/red\"}")),
				() -> theLeagueSavesResultsOf(race, he));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 201", "HTTP 400"));
		assertThat(db.sql("select count(*) from result where competitor_id = ?").param(he).query(Long.class).single())
				.as("a result was written beside the run that waits").isZero();
	}

	/** The league's save itself, by its own door, over these members. */
	private String theLeagueSavesResultsOf(long race, long... these) {
		List<String> rows = new ArrayList<>();

		for (long one : these) {
			rows.add("{\"memberNumber\": \"" + numberOf(one) + "\", \"seconds\": 3600}");
		}

		return sent(post("/api/races/" + race + "/results").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON).content("{\"rows\": [" + String.join(", ", rows) + "]}"));
	}

	/** A team these stand in, each since 2027, led by the first of them. */
	private long aTeam(String name, long leader, long... others) {
		long team = db.sql("insert into team (slug, name, bio, link, place_id, first_season, admin_id) values (?, ?, '',"
						+ " '', (select id from place where rank = 1), 2027, ?) returning id")
				.params(name.toLowerCase().replace(' ', '-'), name, leader).query(Long.class).single();
		teams.add(team);
		inTheTeam(team, leader);

		for (long one : others) {
			inTheTeam(team, one);
		}

		return team;
	}

	private void inTheTeam(long team, long member) {
		db.sql("insert into team_membership (competitor_id, team_id, season_from) values (?, ?, 2027)")
				.params(member, team).update();
	}

	private void theSeason2027Froze() {
		db.sql("insert into season_frozen (season, frozen_at) values (2027, ?)").param(Timestamp.from(NOW)).update();
	}

	private String theSeason2028IsCancelledFor(long member) {
		return sent(delete("/api/members/" + numberOf(member) + "/membership").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
				.content("{\"basis\": \"feeExempt\", \"season\": 2028, \"reason\": \"recordingError\"}"));
	}

	/**
	 * S2, THE FIRST ROAD: the season of a leader is cancelled and the next leader, whose key is the smaller, is told.
	 * The league saves results of both meanwhile. A save that held them {@code for update} held the next leader and
	 * waited for the one whose season goes, while the cancellation waited to name the next one in a message.
	 */
	@Test
	void aCancellationThatTellsTheNextLeaderAndASaveOfResultsOverBoth() throws Exception {
		long next = member("Sledeci", "Vodja", "M", true);
		long leader = member("Dosadasnji", "Vodja", "M", true);
		long race = aRace("red-kljuceva-storno-vodje");
		aTeam("Red Storno Vodje", leader, next);
		holds2028(next);
		holds2028(leader);
		theSeason2027Froze();

		Came came = raced(holdingTheTable("message"), () -> theSeason2028IsCancelledFor(leader),
				() -> theLeagueSavesResultsOf(race, next, leader));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 201"));
		assertThat(told(next)).as("the next leader is told he leads, and of his result").hasSize(2);
	}

	/**
	 * AND WHOEVER ONLY STANDS IN THE TEAM IS NAMED BY THE CANCELLATION AND NOT STOPPED BY IT: his result can be saved and
	 * his card decided while it runs. It is stopped at the message here, with everybody it holds in its hand, and his row
	 * is asked for with {@code nowait}, at the strength those two ask for it.
	 */
	@Test
	void aCancellationLetsThroughWhoeverWritesAboutSomebodyWhoOnlyStandsInTheTeam() throws Exception {
		long leader = member("Dosadasnji", "Vodja", "M", true);
		long next = member("Sledeci", "Vodja", "M", true);
		long stands = member("Samo", "U Timu", "M", true);
		aTeam("Red Storno Propusta", leader, next, stands);
		holds2028(leader);
		holds2028(next);
		holds2028(stands);
		theSeason2027Froze();
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction atTheMessage = new AHeldTransaction(pool); AHeldTransaction writes = new AHeldTransaction(pool)) {
			holdingTheTable("message").accept(atTheMessage.db());

			List<Future<String>> cancelling = List.of(requests.submit(() -> theSeason2028IsCancelledFor(leader)));
			atTheMessage.untilBehind(1, cancelling);

			assertThatCode(() -> writes.db().sql("select id from competitor where id = ? for no key update nowait")
					.param(stands).query(Long.class).single())
					.as("a cancellation stopped somebody who writes about a member of the team").doesNotThrowAnyException();
			writes.commit();
			atTheMessage.commit();

			assertThat(cancelling.getFirst().get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
		} finally {
			requests.shutdownNow();
		}
	}

	/**
	 * S2, THE SECOND ROAD: a member accepts the invitation of one team while another team's waits, and that team's
	 * leader, whose key is the smaller, is told. The league saves results of him and of that leader meanwhile.
	 */
	@Test
	void anAcceptedInvitationToATeamThatTellsAnotherLeaderAndASaveOfResultsOverBoth() throws Exception {
		long otherLeader = member("Drugi", "Vodja", "M", true);
		long leader = member("Prvi", "Vodja", "M", true);
		long accepts = member("Prihvata", "Poziv Tima", "M", true);
		long race = aRace("red-kljuceva-poziv-tima");
		long joined = aTeam("Red Poziv Prvi", leader);
		long missed = aTeam("Red Poziv Drugi", otherLeader);

		for (long one : new long[] {otherLeader, leader, accepts}) {
			holds2028(one);
		}

		account("prihvata-poziv-tima@primer.rs", accepts, "competitor", NOW);
		long invitation = db.sql("insert into team_invitation (team_id, competitor_id, season) values (?, ?, 2028)"
				+ " returning id").params(joined, accepts).query(Long.class).single();
		db.sql("insert into team_invitation (team_id, competitor_id, season) values (?, ?, 2028)")
				.params(missed, accepts).update();

		Came came = raced(holdingTheTable("message"),
				() -> sent(put("/api/teams/" + joined + "/invitations/" + invitation).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("prihvata-poziv-tima@primer.rs")))
						.contentType(MediaType.APPLICATION_JSON).content("{\"accepted\": true}")),
				() -> theLeagueSavesResultsOf(race, otherLeader, accepts));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 201"));
	}

	/**
	 * N2, THE FIRST PAIR: a question to a partner names the one who asks and then the one asked, whose key is the
	 * smaller. The league saves results of both, and is first in the queue for the row of the one asked.
	 */
	@Test
	void aQuestionToAPartnerAndASaveOfResultsOverBoth() throws Exception {
		long asked = member("Pitana", "Za Par", "F", true);
		long asks = member("Pita", "Za Par", "M", true);
		long race = aRace("red-kljuceva-pitanje-za-par");
		holds2028(asked);
		holds2028(asks);
		account("pita-za-par@primer.rs", asks, "competitor", NOW);

		Came came = raced(holdingTheRowOf(asked), () -> theLeagueSavesResultsOf(race, asked, asks),
				() -> sent(post("/api/pairs").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("pita-za-par@primer.rs")))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"memberNumber\": \"" + numberOf(asked) + "\"}")));

		came.assertNoDeadlock();
		assertThat(came.first()).isEqualTo("HTTP 201");
		assertThat(came.second()).startsWith("HTTP 20");
	}

	/**
	 * THE TURN OF THE YEAR names the next leader of a team first and the other half of a pair after him, whose key is the
	 * smaller. The league saves results of the two meanwhile. The turn is taken back at the end.
	 */
	@Test
	void theTurnOfTheYearThatTellsTwoMembersAndASaveOfResultsOverBoth() throws Exception {
		long half = member("Ostaje", "Bez Para", "F", true);
		long next = member("Sledeci", "Od Januara", "M", true);
		long lapsed = member("Istekla", "Clanarina", "M", true);
		long race = aRace("red-kljuceva-prelaz-godine");
		aTeam("Red Prelaz Godine", lapsed, next);
		paired(lapsed, half);
		holds2028(half);
		holds2028(next);
		holds2027(lapsed);
		holds2027(next);

		Came came = raced(holdingTheTable("message"), () -> {
			try {
				new TransactionTemplate(transactions).executeWithoutResult(turning -> {
					aSeasonBegins.begin(2028);
					turning.setRollbackOnly();
				});

				return "TURNED";
			} catch (Exception thrown) {
				return named(thrown);
			}
		}, () -> theLeagueSavesResultsOf(race, half, next));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("TURNED", "HTTP 201"));
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* THE MEMBER BEFORE HIS CARD IN THE QUEUE (finding N2 of the review of PR 975)                                   */
	/* ------------------------------------------------------------------------------------------------------------ */

	/** What waits for a moderator about a member, one of each kind a decision holds the card of. */
	enum Card {
		WORDS, A_PICTURE, A_RATING, A_RUN, A_TEAM
	}

	private long photo() {
		return db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter) values"
						+ " ('image/jpeg', 1000, ?, 0.3, 0.7, 0.45) returning id")
				.param(String.format("%064x", 0xb9755L * 1_000_000 + ++issued)).query(Long.class).single();
	}

	private long waits(Card card, long member, long race) {
		String values = " values (?, ?, 'Ceka', 'Novi opis', ";

		return switch (card) {
			case WORDS -> db.sql("insert into verification (queue, competitor_id, subject, body) values ('profiles', ?,"
					+ " 'Ceka', 'Novi opis') returning id").param(member).query(Long.class).single();
			case A_PICTURE -> db.sql("insert into verification (queue, competitor_id, subject, body, photo_id) values"
					+ " ('profiles', ?, 'Ceka', '', ?) returning id").params(member, photo()).query(Long.class).single();
			case A_RATING -> db.sql("insert into verification (queue, competitor_id, subject, body,"
							+ " comment_submission_id)" + values + "?) returning id")
					.params("comments", member, db.sql("insert into comment_submission (event_id, competitor_id,"
									+ " rating_organisation, rating_value, rating_ambience, body) values ((select event_id"
									+ " from race where id = ?), ?, 1, 1, 1, 'Novi opis') returning id")
							.params(race, member).query(Long.class).single())
					.query(Long.class).single();
			case A_RUN -> db.sql("insert into verification (queue, competitor_id, subject, body, result_submission_id)"
							+ values + "?) returning id")
					.params("results", member, db.sql("insert into result_submission (competitor_id, race_id, race_date,"
									+ " race_name, race_kind, event_kind, place_id, distance_km, ascent_m, descent_m, seconds,"
									+ " link, comment) values (?, null, date '2026-05-01', 'Opisana', 'length', 'race',"
									+ " (select id from place where rank = 1), 10.00, 50, 50, 3500,"
									+ " 'https://primer.rs/red', '') returning id")
							.param(member).query(Long.class).single())
					.query(Long.class).single();
			case A_TEAM -> db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id,"
							+ " raised_at)" + values + "?, timestamptz '2027-11-25 10:00:00+00') returning id")
					.params("teams", member, db.sql("insert into team_proposal (competitor_id, name, bio, link, city,"
									+ " country_id) values (?, 'Red Novi Tim', 'Opis', '', 'Zemun', (select id from"
									+ " country where code = 'RS')) returning id")
							.param(member).query(Long.class).single())
					.query(Long.class).single();
		};
	}

	/** The moderator's answer about the card, naming what the card shows, as the screen sends it. */
	private String decided(Card kind, long card, boolean approved, long race) {
		String seen = switch (kind) {
			case WORDS -> ", \"seenText\": \"Novi opis\"";
			case A_PICTURE -> ", \"seenPhotoId\": " + db.sql("select photo_id from verification where id = ?").param(card)
					.query(Long.class).single() + ", \"seenCrop\": {\"x\": 0.3, \"y\": 0.7, \"size\": 0.45}";
			case A_TEAM -> ", \"seenTeam\": {\"name\": \"Red Novi Tim\", \"city\": \"Zemun\", \"country\": \"RS\","
					+ " \"bio\": \"Opis\", \"link\": \"\"}";
			case A_RUN -> approved ? ", \"raceId\": " + race : "";
			case A_RATING -> "";
		};

		return sent(post("/api/verification/" + card + "/decision").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
				.content(TheRunHeSaw.beside(db, card, "{\"approved\": " + approved
						+ (approved ? "" : ", \"reason\": \"Nije u redu\"") + seen + "}")));
	}

	/** The session of the member's account held, which stops his deletion once it holds him and before anything goes. */
	private static Consumer<JdbcClient> holdingTheSessionOf(long member) {
		return holding -> holding.sql("select id from account_session where account_id = (select id from account where"
				+ " competitor_id = ?) for update").param(member).query(Long.class).single();
	}

	/**
	 * THE DELETION OF A MEMBER FIRST, AND A DECISION ABOUT WHAT WAITS FOR A MODERATOR ABOUT HIM BEHIND IT. The deletion
	 * holds him and takes his cards with him; a decision that took the card first held it and waited for him. Behind
	 * him, the decision finds nothing left to answer and says so, and nothing of the approval is written.
	 */
	@ParameterizedTest
	@CsvSource({"WORDS,true", "WORDS,false", "A_PICTURE,true", "A_PICTURE,false", "A_RATING,true", "A_RATING,false",
			"A_RUN,true", "A_RUN,false", "A_TEAM,true", "A_TEAM,false"})
	void theDeletionOfAMemberFirstAndADecisionAboutHisCardBehindIt(Card kind, boolean approved) throws Exception {
		long gone = member("Ceka", "Odluku", "M", true);
		String email = "brisanje-pa-odluka-" + kind.name().toLowerCase().replace('_', '-') + "-" + approved
				+ "@primer.rs";
		long race = aRace("red-kljuceva-brisanje-pa-odluka");
		holds2028(gone);
		account(email, gone, "competitor", NOW);
		sessionOf(email);
		long card = waits(kind, gone, race);

		Came came = raced(holdingTheSessionOf(gone), () -> deletedByTheAdministration(gone),
				() -> decided(kind, card, approved, race));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 409"));
		assertThat(stands(gone)).isFalse();
		assertThat(db.sql("select count(*) from team where name = 'Red Novi Tim'").query(Long.class).single()).isZero();
	}

	/**
	 * AND THE DECISION FIRST, STOPPED AT THE CARD, WITH THE DELETION BEHIND IT: the decision holds the member already, so
	 * the deletion waits for it and then takes him.
	 */
	@ParameterizedTest
	@CsvSource({"WORDS,true", "WORDS,false", "A_PICTURE,true", "A_PICTURE,false", "A_RATING,true", "A_RATING,false",
			"A_RUN,true", "A_RUN,false", "A_TEAM,true", "A_TEAM,false"})
	void aDecisionAboutHisCardFirstAndTheDeletionOfTheMemberBehindIt(Card kind, boolean approved) throws Exception {
		long gone = member("Ceka", "Odluku", "M", true);
		String email = "odluka-pa-brisanje-" + kind.name().toLowerCase().replace('_', '-') + "-" + approved
				+ "@primer.rs";
		long race = aRace("red-kljuceva-odluka-pa-brisanje");
		holds2028(gone);
		account(email, gone, "competitor", NOW);
		long card = waits(kind, gone, race);

		Came came = raced(holdingTheCard(card), () -> decided(kind, card, approved, race),
				() -> deletedByTheAdministration(gone));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
		assertThat(stands(gone)).isFalse();
	}

	private static Consumer<JdbcClient> holdingTheCard(long card) {
		return holding -> holding.sql("select id from verification where id = ? for update").param(card)
				.query(Long.class).single();
	}

	/**
	 * A DECISION THAT HOLDS THE MEMBER LETS THROUGH WHOEVER ONLY NAMES HIM: a message to him, a line of a table. It is
	 * stopped at the card here, with his row in its hand, and the share is asked for with {@code nowait}, so a hold
	 * that stops it is an error at once and not a wait.
	 */
	@ParameterizedTest
	@EnumSource(Card.class)
	void aDecisionThatHoldsTheMemberLetsThroughWhoeverOnlyNamesHim(Card kind) throws Exception {
		long he = member("Ceka", "Odluku", "M", true);
		long race = aRace("red-kljuceva-odluka-propusta");
		holds2028(he);
		long card = waits(kind, he, race);
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction atTheCard = new AHeldTransaction(pool); AHeldTransaction names = new AHeldTransaction(pool)) {
			holdingTheCard(card).accept(atTheCard.db());

			List<Future<String>> deciding = new ArrayList<>();
			deciding.add(requests.submit(() -> decided(kind, card, true, race)));
			atTheCard.untilBehind(1, deciding);

			assertThatCode(() -> names.db().sql("select id from competitor where id = ? for key share nowait").param(he)
					.query(Long.class).single()).as("a decision stopped somebody who only names the member")
					.doesNotThrowAnyException();
			names.commit();
			atTheCard.commit();

			assertThat(deciding.getFirst().get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
		} finally {
			requests.shutdownNow();
		}
	}

	/**
	 * THE MEMBER'S OWN CHANGE OF HIS PROFILE writes his row and then the words that wait, so an approval of those words
	 * that held the card and then came for his row was the other half of a cycle. The approval is stopped at the card
	 * and the change comes meanwhile.
	 */
	@Test
	void anApprovalOfHisWordsFirstAndHisOwnChangeOfHisProfileBehindIt() throws Exception {
		long he = member("Menja", "Profil", "M", true);
		holds2028(he);
		account("menja-profil@primer.rs", he, "competitor", NOW);
		long card = waits(Card.WORDS, he, 0);

		Came came = raced(holdingTheCard(card), () -> decided(Card.WORDS, card, true, 0),
				() -> sent(put("/api/me").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("menja-profil@primer.rs")))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"bio\": \"Jos noviji opis\", \"address\": \"Nova 2\"}")));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 200"));
		assertThat(db.sql("select bio from competitor where id = ?").param(he).query(String.class).single())
				.as("the words that were approved are the ones the moderator read").isEqualTo("Novi opis");
	}

	/**
	 * THE MEMBER TAKES HIS PICTURES DOWN WHILE THE ONE THAT WAITS IS BEING APPROVED: the removal writes his row and takes
	 * the card, in the approval's order. It is stopped as the card goes, and the approval comes meanwhile and finds the
	 * card gone.
	 */
	@Test
	void theRemovalOfHisPicturesFirstAndTheApprovalOfTheOneThatWaitsBehindIt() throws Exception {
		long he = member("Skida", "Slike", "M", true);
		holds2028(he);
		account("skida-slike@primer.rs", he, "competitor", NOW);
		db.sql("update competitor set photo_id = ? where id = ?").params(photo(), he).update();
		long card = waits(Card.A_PICTURE, he, 0);
		db.sql("insert into verification_lock (verification_id, held_by, held_until) values (?, (select id from account"
				+ " where email = ?), ?)").params(card, CASHIER, Timestamp.from(NOW.plusSeconds(600))).update();

		Came came = raced(holding -> holding.sql("select verification_id from verification_lock where verification_id = ?"
						+ " for update").param(card).query(Long.class).single(),
				() -> sent(delete("/api/me/photo").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessionOf("skida-slike@primer.rs")))),
				() -> decided(Card.A_PICTURE, card, true, 0));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 409"));
		assertThat(db.sql("select count(*) from competitor where id = ? and photo_id is not null").param(he)
				.query(Long.class).single()).as("a picture stands after he took them down").isZero();
	}

	private long hisPublishedRating(long member, long race) {
		return db.sql("insert into event_comment (event_id, competitor_id, who, published_at, rating_organisation,"
						+ " rating_value, rating_ambience, body) values ((select event_id from race where id = ?), ?, 'On',"
						+ " now(), 3, 3, 3, '') returning id")
				.params(race, member).query(Long.class).single();
	}

	private String takesHisRatingDown(String email, long rating) {
		return sent(delete("/api/comments/" + rating).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, sessionOf(email))));
	}

	/**
	 * THE MEMBER TAKES HIS RATING DOWN WHILE HIS NEWER ONE IS BEING APPROVED: he is held and then the card, in the
	 * approval's order. The approval is stopped at the card, the deletion of the rating comes behind it, and after its
	 * 204 nothing of his about the event is published.
	 */
	@Test
	void theApprovalOfHisRatingFirstAndHisTakingItDownBehindIt() throws Exception {
		long he = member("Skida", "Ocenu", "M", true);
		long race = aRace("red-kljuceva-ocena-odobrenje");
		holds2028(he);
		account("skida-ocenu@primer.rs", he, "competitor", NOW);
		long rating = hisPublishedRating(he, race);
		long card = waits(Card.A_RATING, he, race);

		Came came = raced(holdingTheCard(card), () -> decided(Card.A_RATING, card, true, race),
				() -> takesHisRatingDown("skida-ocenu@primer.rs", rating));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
		assertThat(db.sql("select count(*) from event_comment where competitor_id = ?").param(he).query(Long.class)
				.single()).isZero();
	}

	/** AND THE TAKING DOWN FIRST, stopped as the card goes, with the approval behind it: the card is gone. */
	@Test
	void hisTakingHisRatingDownFirstAndTheApprovalOfTheOneThatWaitsBehindIt() throws Exception {
		long he = member("Skida", "Ocenu", "M", true);
		long race = aRace("red-kljuceva-ocena-skidanje");
		holds2028(he);
		account("skida-ocenu-prvi@primer.rs", he, "competitor", NOW);
		long rating = hisPublishedRating(he, race);
		long card = waits(Card.A_RATING, he, race);

		Came came = raced(holding -> holding.sql("select id from event_comment where id = ? for update").param(rating)
						.query(Long.class).single(),
				() -> takesHisRatingDown("skida-ocenu-prvi@primer.rs", rating),
				() -> decided(Card.A_RATING, card, true, race));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 409"));
		assertThat(db.sql("select count(*) from event_comment where competitor_id = ?").param(he).query(Long.class)
				.single()).isZero();
	}

	/** AND HIS DELETION WHILE HE TAKES HIS RATING DOWN, which takes him and then his cards: he finds nobody. */
	@Test
	void theDeletionOfAMemberFirstAndHisTakingHisRatingDownBehindIt() throws Exception {
		long gone = member("Skida", "Ocenu", "M", true);
		long race = aRace("red-kljuceva-ocena-brisanje");
		holds2028(gone);
		account("skida-ocenu-obrisan@primer.rs", gone, "competitor", NOW);
		long rating = hisPublishedRating(gone, race);
		waits(Card.A_RATING, gone, race);
		String his = sessionOf("skida-ocenu-obrisan@primer.rs");
		long another = db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, 'Liga',"
				+ " 'Red', '') returning id").param(gone).query(Long.class).single();

		Came came = raced(holding -> holding.sql("select id from message where id = ? for update").param(another)
						.query(Long.class).single(),
				() -> deletedByTheAdministration(gone),
				() -> sent(delete("/api/comments/" + rating).with(csrf()).cookie(new Cookie(SessionCookie.NAME, his))));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 404"));
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* A LEADER'S SEASON IS CANCELLED WHILE THE NEXT LEADER GOES (finding N3 of the review of PR 975)                 */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * THE CANCELLATION FIRST, AND THE DELETION OF THE NEXT LEADER BEHIND IT: he is held from the cancellation's first
	 * lines, so he is told and then goes. Told without being held, he was gone by the time the message was checked and
	 * the cancellation answered 500 ({@code message_to_fk}).
	 *
	 * @param broughtHimIn whether the next leader brought the other in, so that his deletion holds the other's row too,
	 *                     which with a cancellation that held only its own member was a deadlock
	 */
	@ParameterizedTest
	@CsvSource({"true", "false"})
	void aCancellationThatTellsTheNextLeaderFirstAndHisDeletionBehindIt(boolean broughtHimIn) throws Exception {
		long next = member("Sledeci", "Vodja", "M", true);
		long leader = member("Dosadasnji", "Vodja", "M", true);
		aTeam("Red Storno I Brisanje", leader, next);

		if (broughtHimIn) {
			broughtIn(leader, next);
		}

		holds2028(next);
		holds2028(leader);
		theSeason2027Froze();

		Came came = raced(holdingTheTable("message"), () -> theSeason2028IsCancelledFor(leader),
				() -> deletedByTheAdministration(next));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
	}

	/**
	 * AND THE DELETION OF THE NEXT LEADER FIRST: the cancellation waits for him, reads the team again and tells the one
	 * who leads now that he is gone.
	 */
	@ParameterizedTest
	@CsvSource({"true", "false"})
	void theDeletionOfTheNextLeaderFirstAndACancellationBehindIt(boolean broughtHimIn) throws Exception {
		long next = member("Sledeci", "Vodja", "M", true);
		long leader = member("Dosadasnji", "Vodja", "M", true);
		long third = member("Treci", "Clan", "M", true);
		String email = "sledeci-vodja-" + broughtHimIn + "@primer.rs";
		aTeam("Red Brisanje I Storno", leader, next, third);

		if (broughtHimIn) {
			broughtIn(leader, next);
		}

		for (long one : new long[] {next, leader, third}) {
			holds2028(one);
		}

		account(email, next, "competitor", NOW);
		sessionOf(email);
		theSeason2027Froze();

		Came came = raced(holdingTheSessionOf(next), () -> deletedByTheAdministration(next),
				() -> theSeason2028IsCancelledFor(leader));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 200"));
		assertThat(told(third)).as("the one who leads once the next one is gone").hasSize(1);
	}

	/**
	 * THE NEXT LEADER IS HELD BEFORE THE MEMBER HIMSELF WHERE HIS KEY IS THE SMALLER. The case holds the member's row, so
	 * the cancellation stops while it takes its members, and the deletion of the next leader, who brought him in, takes
	 * its own two rows in the order of their keys meanwhile.
	 */
	@Test
	void aCancellationStoppedWhileItTakesItsMembersAndTheDeletionOfTheOlderNextLeaderBehindIt() throws Exception {
		long next = member("Sledeci", "Vodja", "M", true);
		long leader = member("Dosadasnji", "Vodja", "M", true);
		aTeam("Red Storno U Pola", leader, next);
		broughtIn(leader, next);
		holds2028(next);
		holds2028(leader);
		theSeason2027Froze();

		Came came = raced(holdingTheRowOf(leader), () -> theSeason2028IsCancelledFor(leader),
				() -> deletedByTheAdministration(next));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
	}

	/**
	 * THE ADMINISTRATION TAKES AWAY WHAT OF HIS WAITS, AND A MODERATOR ANSWERS THE SAME CARD BEHIND IT (finding 1 of the
	 * review of PR 980): his picture set, his picture taken down, his words written. Each door took the card and then his
	 * row, the decision his row and then the card. The administration is stopped as the card goes, and the decision comes
	 * meanwhile, waits for him, and finds the card gone.
	 */
	@ParameterizedTest
	@CsvSource({"SETS_A_PICTURE,true", "SETS_A_PICTURE,false", "TAKES_THE_PICTURE_DOWN,true",
			"TAKES_THE_PICTURE_DOWN,false", "WRITES_HIS_WORDS,true", "WRITES_HIS_WORDS,false"})
	void theAdministrationFirstAndADecisionAboutWhatItTakesAwayBehindIt(String door, boolean approved) throws Exception {
		long he = member("Administracija", "Prva", "M", true);
		holds2028(he);
		db.sql("update competitor set photo_id = ? where id = ?").params(photo(), he).update();
		Card kind = "WRITES_HIS_WORDS".equals(door) ? Card.WORDS : Card.A_PICTURE;
		long card = waits(kind, he, 0);
		db.sql("insert into verification_lock (verification_id, held_by, held_until) values (?, (select id from account"
				+ " where email = ?), ?)").params(card, CASHIER, Timestamp.from(NOW.plusSeconds(600))).update();
		String his = "/api/members/" + numberOf(he);

		Came came = overlapped(holding -> holding.sql("select verification_id from verification_lock where verification_id"
						+ " = ? for update").param(card).query(Long.class).single(), () -> switch (door) {
					case "SETS_A_PICTURE" -> sent(multipart(his + "/photo")
							.file(new MockMultipartFile("picture", "nova.jpg", "image/jpeg", aPicture()))
							.param("cropX", "0.25").param("cropY", "0.75").param("cropSize", "0.5").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)));
					case "TAKES_THE_PICTURE_DOWN" -> sent(delete(his + "/photo").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)));
					default -> sent(put(his + "/bio").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
							.contentType(MediaType.APPLICATION_JSON).content("{\"bio\": \"Tekst administracije\"}"));
				}, () -> decided(kind, card, approved, 0));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 409"));
		assertThat(told(he)).as("he is told of the administration's change and of no decision").hasSize(1);
	}

	private static byte[] aPicture() throws IOException {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(200, 200, BufferedImage.TYPE_INT_RGB), "jpg", bytes);

		return bytes.toByteArray();
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* THE RACE BEFORE THE MEMBER, BY WHOEVER WRITES A RESULT (the review of PR 980)                                   */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * {@link #raced} for two requests of which the second may also be let through: it is waited for until it is stopped or
	 * answered. What a case then asserts is what the two left behind, so a hold that is missing falls on that and not on a
	 * clock.
	 */
	private Came overlapped(Consumer<JdbcClient> stop, Callable<String> first, Callable<String> second) throws Exception {
		ExecutorService two = Executors.newFixedThreadPool(2);

		try {
			Future<String> one;
			Future<String> other;

			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				stop.accept(holding.db());
				one = two.submit(first);
				stoppedOrAnswered(holding, 1, one);
				other = two.submit(second);
				stoppedOrAnswered(holding, 2, other);
				holding.commit();
			}

			return new Came(one.get(60, TimeUnit.SECONDS), other.get(60, TimeUnit.SECONDS));
		} finally {
			two.shutdownNow();
		}
	}

	private static void stoppedOrAnswered(AHeldTransaction holding, int behind, Future<String> request) throws Exception {
		Instant deadline = Instant.now().plusSeconds(10);

		while (holding.behind() < behind && !request.isDone()) {
			assertThat(Instant.now()).as("a request was neither stopped nor answered").isBefore(deadline);
			Thread.sleep(20);
		}
	}

	private long eventOf(long race) {
		return db.sql("select event_id from race where id = ?").param(race).query(Long.class).single();
	}

	/** A second race of the event of this one, on the same day. */
	private long anotherRaceOfItsEvent(long race) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) select event_id, 'Druga trka', true, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m from race where id = ? returning id")
				.param(race).query(Long.class).single();
	}

	private String rates(long event, String session) {
		return sent(post("/api/comments").with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
				.contentType(MediaType.APPLICATION_JSON).content("{\"eventId\": " + event
						+ ", \"organisation\": 4, \"value\": 4, \"ambience\": 4, \"body\": \"Lepo\"}"));
	}

	private String describes(long event, String session) {
		return sent(post("/api/results").with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
				.contentType(MediaType.APPLICATION_JSON).content("{\"eventId\": " + event
						+ ", \"raceName\": \"Opisana\", \"day\": \"2027-05-01\", \"raceKind\": \"length\","
						+ " \"distanceKm\": 10.00, \"ascentM\": 50, \"descentM\": 50, \"seconds\": 3500,"
						+ " \"link\": \"https://primer.rs/opisana\", \"comment\": \"\"}"));
	}

	private String theEventIsDeleted(long event) {
		return sent(delete("/api/events/" + event).with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)));
	}

	/** What writes about him onto an event, and what holds a race of it and waits for him (review of PR 992, S1). */
	enum AboutTheEvent { A_RATING, A_DESCRIBED_RUN }

	enum AtTheRace { A_CORRECTION, AN_APPROVAL, THE_SAVE }

	/**
	 * THE EVENT DELETED WHILE TWO REQUESTS ABOUT ONE MEMBER ARE UNDER WAY: one about to write onto the event with his
	 * row, one holding a race of it and waiting for his row. All three go through, in whatever order.
	 */
	@ParameterizedTest
	@CsvSource({"A_RATING,A_CORRECTION", "A_RATING,AN_APPROVAL", "A_RATING,THE_SAVE",
			"A_DESCRIBED_RUN,A_CORRECTION", "A_DESCRIBED_RUN,AN_APPROVAL", "A_DESCRIBED_RUN,THE_SAVE"})
	void theEventIsDeletedWhileOneWritesOntoItAndAnotherHoldsItsRace(AboutTheEvent first, AtTheRace second)
			throws Exception {
		long he = member("Dva", "Zahteva", "M", true);
		holds2027(he);
		account("dva-zahteva@primer.rs", he, "competitor", NOW);
		String session = sessionOf("dva-zahteva@primer.rs");
		long race = aRaceOf2027("red-kljuceva-brisanje-dogadjaja");
		long event = eventOf(race);
		long result = aResult(race, he, 3600, 6.01);
		long other = second == AtTheRace.THE_SAVE ? anotherRaceOfItsEvent(race) : race;
		long card = second == AtTheRace.AN_APPROVAL ? aRunFromTheCalendarWaits(race, he, 3400, result) : 0;
		ExecutorService three = Executors.newFixedThreadPool(3);

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holdingTheRowOf(he).accept(holding.db());
			Future<String> one = three.submit(() -> first == AboutTheEvent.A_RATING ? rates(event, session)
					: describes(event, session));
			holding.untilBehind(1, List.of(one));
			Future<String> two = three.submit(() -> switch (second) {
				case A_CORRECTION -> sent(aCorrectionOfHis(result, session, 3300));
				case AN_APPROVAL -> approved(card);
				case THE_SAVE -> saved(other, he, 3300);
			});
			holding.untilBehind(2, List.of(one, two));
			Future<String> gone = three.submit(() -> theEventIsDeleted(event));
			holding.untilBehind(3, List.of(one, two, gone));
			holding.commit();

			String all = one.get(60, TimeUnit.SECONDS) + " | " + two.get(60, TimeUnit.SECONDS) + " | "
					+ gone.get(60, TimeUnit.SECONDS);

			assertThat(all).doesNotContain("deadlock").doesNotContain("THROWN").doesNotContain("HTTP 500")
					.endsWith("HTTP 204");
			assertThat(one.get()).isEqualTo("HTTP 201");
		} finally {
			three.shutdownNow();
		}
	}

	/**
	 * AN APPROVAL OF A RATING IN THE MIDDLE OF ITS WORK HOLDS HIS ROW AND THE CARD AND HAS YET TO WRITE ONTO THE EVENT:
	 * the deletion of the event waits for him at his row, and not at the card with the event already held against that
	 * write.
	 */
	@Test
	void theDeletionOfAnEventWaitsForAMemberWhoseRatingIsBeingApprovedBeforeItTakesTheEvent() throws Exception {
		long he = member("Ocena", "Odobrava", "M", true);
		long race = aRaceOf2027("red-kljuceva-ocena-se-odobrava");
		long event = eventOf(race);
		long card = waits(Card.A_RATING, he, race);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction approval = new AHeldTransaction(pool)) {
			approval.db().sql("select id from competitor where id = ? for no key update").param(he)
					.query(Long.class).single();
			approval.db().sql("select id from verification where id = ? for update").param(card)
					.query(Long.class).single();
			Future<String> gone = one.submit(() -> theEventIsDeleted(event));
			approval.untilBehind(1, List.of(gone));

			assertThatCode(() -> {
				approval.db().sql("insert into event_comment (event_id, competitor_id, who, published_at,"
								+ " rating_organisation, rating_value, rating_ambience, body) values (?, ?, 'On',"
								+ " now(), 1, 1, 1, 'Novi opis')")
						.params(event, he).update();
				approval.commit();
			}).doesNotThrowAnyException();
			assertThat(gone.get(60, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			one.shutdownNow();
		}
	}

	/**
	 * A WRITE OF ONE OF ITS RACES HOLDS THE EVENT AND THEN THE RACE: the deletion of the event waits for it at the
	 * event, and not with a race already held against it.
	 */
	@Test
	void theDeletionOfAnEventTakesTheEventBeforeItsRaces() throws Exception {
		long race = aRaceOf2027("red-kljuceva-dogadjaj-pre-trke");
		long event = eventOf(race);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction edit = new AHeldTransaction(pool)) {
			edit.db().sql("select id from btl_event where id = ? for no key update").param(event)
					.query(Long.class).single();
			Future<String> gone = one.submit(() -> theEventIsDeleted(event));
			edit.untilBehind(1, List.of(gone));

			assertThatCode(() -> {
				edit.db().sql("select id from race where id = ? for no key update").param(race)
						.query(Long.class).single();
				edit.commit();
			}).doesNotThrowAnyException();
			assertThat(gone.get(60, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			one.shutdownNow();
		}
	}

	/**
	 * THE RACES BEFORE THE MEMBERS AT THE DELETION OF AN EVENT: stopped at the row of a member whose rating of it
	 * waits, it holds its races already (review of PR 996, N4).
	 */
	@Test
	void theDeletionOfAnEventTakesItsRacesBeforeTheMembersWhoRatedIt() throws Exception {
		long he = member("Ocena", "Posle", "M", true);
		long race = aRaceOf2027("red-kljuceva-trke-pre-ocenjivaca");
		long event = eventOf(race);
		waits(Card.A_RATING, he, race);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction him = new AHeldTransaction(pool)) {
			holdingTheRowOf(he).accept(him.db());
			Future<String> gone = one.submit(() -> theEventIsDeleted(event));
			him.untilBehind(1, List.of(gone));

			try (AHeldTransaction probe = new AHeldTransaction(pool)) {
				assertThatThrownBy(() -> probe.db().sql("select id from race where id = ? for no key update nowait")
						.param(race).query(Long.class).single()).hasStackTraceContaining("could not obtain lock");
			}

			him.commit();
			assertThat(gone.get(60, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			one.shutdownNow();
		}
	}

	/**
	 * THE EVENT BEFORE THE MEMBER AT THE APPROVAL OF A DESCRIBED RUN: stopped at his row, it holds the event already
	 * (review of PR 992, N4).
	 */
	@Test
	void theApprovalOfADescribedRunHoldsTheEventBeforeTheMember() throws Exception {
		long he = member("Opisana", "Trka", "M", true);
		long event = eventOf(aRaceOf2027("red-kljuceva-opisana-drzi-dogadjaj"));
		long card = waits(Card.A_RUN, he, 0);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction him = new AHeldTransaction(pool)) {
			holdingTheRowOf(he).accept(him.db());
			Future<String> approval = one.submit(() -> sent(post("/api/verification/" + card + "/decision").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content(TheRunHeSaw.beside(db, card, "{\"approved\": true, \"newRace\": {\"eventId\": " + event + "}}"))));
			him.untilBehind(1, List.of(approval));

			try (AHeldTransaction probe = new AHeldTransaction(pool)) {
				assertThatThrownBy(() -> probe.db().sql("select id from btl_event where id = ? for no key update nowait")
						.param(event).query(Long.class).single()).hasStackTraceContaining("could not obtain lock");
			}

			him.commit();
			approval.get(60, TimeUnit.SECONDS);
		} finally {
			one.shutdownNow();
		}
	}

	/**
	 * A RATING SENT ONCE THE DELETION OF THE EVENT HAS READ WHO RATED IT, AND APPROVED WHILE THE DELETION WAITS (review of
	 * PR 996, N1): the deletion holds nothing of the man who sent it, so nothing but the event can put the two in turn. The
	 * approval stands behind the deletion and finds the card gone. It was {@code deadlock detected}: the approval held the
	 * card and wanted the event, the deletion held the event and came to the card by cascade. His earlier published rating
	 * is held by the case so that an approval which does not take the event first is stopped with the card in its hands.
	 */
	@Test
	void aRatingSentWhileTheDeletionOfTheEventWaitsAndThenApprovedTakesItsTurnAtTheEvent() throws Exception {
		long first = member("Ocenio", "Ranije", "M", true);
		long he = member("Ocenio", "Kasnije", "M", true);
		account("ocenio-kasnije@primer.rs", he, "competitor", NOW);
		holds2027(he);
		String session = sessionOf("ocenio-kasnije@primer.rs");
		long race = aRaceOf2027("red-kljuceva-ocena-kasni");
		long event = eventOf(race);
		aResult(race, he, 3600, 6.01);
		waits(Card.A_RATING, first, race);
		long published = hisPublishedRating(he, race);
		ExecutorService two = Executors.newFixedThreadPool(2);

		try (AHeldTransaction theFirst = new AHeldTransaction(pool);
				AHeldTransaction hisRating = new AHeldTransaction(pool)) {
			holdingTheRowOf(first).accept(theFirst.db());
			hisRating.db().sql("select id from event_comment where id = ? for update").param(published)
					.query(Long.class).single();

			Future<String> gone = two.submit(() -> theEventIsDeleted(event));
			theFirst.untilBehind(1, List.of(gone));

			assertThat(rates(event, session)).isEqualTo("HTTP 201");
			long card = db.sql("select v.id from verification v join comment_submission cs on cs.id ="
							+ " v.comment_submission_id where cs.competitor_id = ?")
					.param(he).query(Long.class).single();

			Future<String> approval = two.submit(() -> decided(Card.A_RATING, card, true, race));
			Instant deadline = Instant.now().plusSeconds(15);

			while (theFirst.behind() + hisRating.behind() < 2 && Instant.now().isBefore(deadline)) {
				Thread.sleep(20);
			}

			assertThat(theFirst.behind() + hisRating.behind()).as("the deletion and the approval both stand").isEqualTo(2);
			theFirst.commit();
			hisRating.untilBehind(1, List.of(gone));
			hisRating.commit();

			assertThat(gone.get(60, TimeUnit.SECONDS) + " | " + approval.get(60, TimeUnit.SECONDS))
					.isEqualTo("HTTP 204 | HTTP 409");
		} finally {
			two.shutdownNow();
		}
	}

	/**
	 * THE EVENT BEFORE THE MEMBER AT THE APPROVAL OF A RATING, AND THE EVENT OF THAT RATING: stopped at his row it holds the
	 * event already, as hard as another writer of the event does, and no other event, the one of another rating of his that
	 * waits among them. A refusal writes nothing onto the event and holds none.
	 */
	@ParameterizedTest
	@CsvSource({"true", "false"})
	void theApprovalOfARatingHoldsItsEventBeforeTheMember(boolean approved) throws Exception {
		long he = member("Ocena", "Drzi", "M", true);
		long ratedAsWell = aRaceOf2027("red-kljuceva-ocena-drugi-dogadjaj");
		long another = eventOf(ratedAsWell);
		long race = aRaceOf2027("red-kljuceva-ocena-drzi-dogadjaj");
		long event = eventOf(race);
		waits(Card.A_RATING, he, ratedAsWell);
		long card = waits(Card.A_RATING, he, race);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction him = new AHeldTransaction(pool)) {
			holdingTheRowOf(he).accept(him.db());
			Future<String> decision = one.submit(() -> decided(Card.A_RATING, card, approved, race));
			him.untilBehind(1, List.of(decision));

			assertThat(db.sql("select id from btl_event where id in (?, ?) for no key update skip locked")
					.params(event, another).query(Long.class).list())
					.containsExactlyInAnyOrderElementsOf(approved ? List.of(another) : List.of(event, another));
			/* A rating sent in the meantime, which only names the event, is not made to wait for it. */
			assertThat(db.sql("select id from btl_event where id = ? for key share skip locked").param(event)
					.query(Long.class).list()).containsExactly(event);

			him.commit();
			assertThat(decision.get(60, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
		} finally {
			one.shutdownNow();
		}
	}

	/** What holds the later running of an event and then a member who rated the earlier one. */
	enum AtTheLaterRunning { AN_APPROVAL_OF_HIS_RATING, AN_EDIT_OF_ITS_RACE }

	/**
	 * AN EARLIER RUNNING DELETED WHILE THE LATER ONE IS WRITTEN (review of PR 998, S1). The later one names the earlier as
	 * the event it was copied from, and the deletion takes that name out of its row, so the deletion holds it before the
	 * members, as everybody else does. Taken at the end instead, the deletion held the man who rated both and wanted the
	 * later running, against an approval or an edit that held the later running and wanted him ({@code deadlock
	 * detected}). A second member who rated the earlier one is held by the case, so that the deletion stands with the
	 * first in its hands.
	 */
	@ParameterizedTest
	@EnumSource(AtTheLaterRunning.class)
	void theDeletionOfAnEarlierRunningTakesItsTurnAtTheLaterOneBeforeTheMembers(AtTheLaterRunning what)
			throws Exception {
		long both = member("Ocenio", "Oba", "M", true);
		long earlierOnly = member("Ocenio", "Starije", "M", true);
		long earlier = aRaceOf2027("red-kljuceva-starije-izdanje-" + what.ordinal());
		long later = aRaceOf2027("red-kljuceva-novije-izdanje-" + what.ordinal());
		wasCopiedFrom(later, earlier);
		aResult(later, both, 3600, 6.01);
		waits(Card.A_RATING, both, earlier);
		waits(Card.A_RATING, earlierOnly, earlier);
		long card = waits(Card.A_RATING, both, later);
		ExecutorService two = Executors.newFixedThreadPool(2);

		try (AHeldTransaction last = new AHeldTransaction(pool)) {
			holdingTheRowOf(earlierOnly).accept(last.db());
			Future<String> gone = two.submit(() -> theEventIsDeleted(eventOf(earlier)));
			last.untilBehind(1, List.of(gone));
			Future<String> written = two.submit(() -> what == AtTheLaterRunning.AN_EDIT_OF_ITS_RACE
					? theRaceBecomes(later, "12.00", 60, 60) : decided(Card.A_RATING, card, true, later));
			last.untilBehind(2, List.of(gone, written));
			last.commit();

			assertThat(gone.get(60, TimeUnit.SECONDS) + " | " + written.get(60, TimeUnit.SECONDS))
					.isEqualTo("HTTP 204 | HTTP 200");
			assertThat(db.sql("select count(*) from btl_event where id = ? and copied_from is null").param(eventOf(later))
					.query(Long.class).single()).isEqualTo(1);
		} finally {
			two.shutdownNow();
		}
	}

	/**
	 * WHAT THE DELETION OF AN EVENT HOLDS WHILE IT WAITS FOR A MEMBER: the event and what was copied from it, and neither
	 * the event it was copied from itself nor one that has nothing to do with it.
	 */
	@Test
	void theDeletionOfAnEventHoldsWhatWasCopiedFromItAndNoOtherEvent() throws Exception {
		long he = member("Ocenio", "Srednje", "M", true);
		long first = aRaceOf2027("red-kljuceva-izdanje-1");
		long second = aRaceOf2027("red-kljuceva-izdanje-2");
		long third = aRaceOf2027("red-kljuceva-izdanje-3");
		long unrelated = aRaceOf2027("red-kljuceva-izdanje-tudje");
		wasCopiedFrom(second, first);
		wasCopiedFrom(third, second);
		waits(Card.A_RATING, he, second);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction him = new AHeldTransaction(pool)) {
			holdingTheRowOf(he).accept(him.db());
			Future<String> gone = one.submit(() -> theEventIsDeleted(eventOf(second)));
			him.untilBehind(1, List.of(gone));

			assertThat(db.sql("select id from btl_event where id in (?, ?, ?, ?) for no key update skip locked")
					.params(eventOf(first), eventOf(second), eventOf(third), eventOf(unrelated)).query(Long.class).list())
					.containsExactlyInAnyOrder(eventOf(first), eventOf(unrelated));

			him.commit();
			assertThat(gone.get(60, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			one.shutdownNow();
		}
	}

	/** The event of the later race becomes a copy of the event of the earlier, as an import of a season writes it. */
	private void wasCopiedFrom(long later, long earlier) {
		db.sql("update btl_event set copied_from = ? where id = ?").params(eventOf(earlier), eventOf(later)).update();
	}

	/** What he sends about himself or about an event, each gone while it waits for his row (review of PR 992, N1). */
	@ParameterizedTest
	@CsvSource({"A_RATING,true", "A_DESCRIBED_RUN,true", "A_RATING,false", "A_DESCRIBED_RUN,false"})
	void whatHeSendsMeetsWhatWasDeletedMeanwhileAndSaysSo(AboutTheEvent what, boolean theEvent) throws Exception {
		long he = member("Zakasneli", "Zapis", "M", true);
		holds2027(he);
		account("zakasneli-zapis@primer.rs", he, "competitor", NOW);
		String session = sessionOf("zakasneli-zapis@primer.rs");
		long race = aRaceOf2027("red-kljuceva-zakasneli-zapis");
		long event = eventOf(race);
		aResult(race, he, 3600, 6.01);
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction deletion = new AHeldTransaction(pool)) {
			if (theEvent) {
				/* His row is left free: a request that did not take the event would read it as still there. */
				deletion.db().sql("delete from btl_event where id = ?").param(event).update();
			} else {
				deletion.db().sql("delete from result where competitor_id = ?").param(he).update();
				deletion.db().sql("delete from account_session where account_id in (select id from account where"
						+ " competitor_id = ?)").param(he).update();
				deletion.db().sql("delete from account where competitor_id = ?").param(he).update();
				deletion.db().sql("delete from membership where competitor_id = ?").param(he).update();
				deletion.db().sql("delete from competitor where id = ?").param(he).update();
			}

			Future<String> sent = one.submit(() -> answered(what, event, session));
			deletion.untilBehind(1, List.of(sent));
			deletion.commit();

			assertThat(sent.get(60, TimeUnit.SECONDS)).isEqualTo(!theEvent ? "404"
					: "400 " + (what == AboutTheEvent.A_RATING ? "theEventIsNotKnown" : "theRaceIsNotKnown"));
		} finally {
			one.shutdownNow();
		}
	}

	/** The status of it, and the reason where it carries one. */
	private String answered(AboutTheEvent what, long event, String session) {
		String content = what == AboutTheEvent.A_RATING
				? "{\"eventId\": " + event + ", \"organisation\": 4, \"value\": 4, \"ambience\": 4, \"body\": \"Lepo\"}"
				: "{\"eventId\": " + event + ", \"raceName\": \"Opisana\", \"day\": \"2027-05-01\", \"raceKind\":"
						+ " \"length\", \"distanceKm\": 10.00, \"ascentM\": 50, \"descentM\": 50, \"seconds\": 3500,"
						+ " \"link\": \"https://primer.rs/opisana\", \"comment\": \"\"}";

		try {
			MockHttpServletResponse answer = http.perform(post(what == AboutTheEvent.A_RATING ? "/api/comments"
					: "/api/results").with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
					.contentType(MediaType.APPLICATION_JSON).content(content)).andReturn().getResponse();
			String body = answer.getContentAsString();

			return (answer.getStatus() + " " + (body.isBlank() ? ""
					: mapper.readTree(body).path("reason").asString(""))).strip();
		} catch (Exception thrown) {
			return named(thrown);
		}
	}

	private long aRaceOf2027(String slug) {
		return aRace(slug, LocalDate.of(2027, 5, 1));
	}

	private String saved(long race, long member, int seconds) {
		return sent(post("/api/races/" + race + "/results").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"rows\": [{\"memberNumber\": \"" + numberOf(member) + "\", \"seconds\": " + seconds + "}]}"));
	}

	private String corrected(long race, long result, int seconds) {
		return sent(put("/api/races/" + race + "/results/" + result).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
				.content("{\"seconds\": " + seconds + "}"));
	}

	private String takenAway(long race, long result) {
		return sent(delete("/api/races/" + race + "/results/" + result).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)));
	}

	private String theRaceBecomes(long race, String kind, String figures) {
		return sent(put("/api/races/" + race).with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON).content("{\"name\": \"Desetka reda kljuceva\", \"renamed\": false,"
						+ " \"date\": \"2027-05-01\", \"kind\": \"" + kind + "\", " + figures
						+ ", \"startTime\": \"\", \"cutoffSeconds\": 0}"));
	}

	private String theRaceBecomes(long race, String km, int ascent, int descent) {
		return theRaceBecomes(race, "length",
				"\"distanceKm\": " + km + ", \"ascentM\": " + ascent + ", \"descentM\": " + descent);
	}

	private long aResult(long race, long member, int seconds, double points) {
		return db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds,"
						+ " points) values (?, ?, date '2027-05-01', 10.00, 50, 50, ?, ?) returning id")
				.params(member, race, seconds, points).query(Long.class).single();
	}

	/** A run of his from the calendar that waits, or a correction of a result of his. */
	private long aRunFromTheCalendarWaits(long race, long member, int seconds, Long corrects) {
		return db.sql("insert into verification (queue, competitor_id, subject, body, result_submission_id) values"
						+ " ('results', ?, 'Ceka', '', ?) returning id")
				.params(member, db.sql("insert into result_submission (competitor_id, race_id, race_date, distance_km,"
								+ " ascent_m, descent_m, seconds, link, comment, amends_result_id) values (?, ?,"
								+ " date '2027-05-01', 10.00, 50, 50, ?, 'https://primer.rs/red', '', ?) returning id")
						.params(member, race, seconds, corrects).query(Long.class).single())
				.query(Long.class).single();
	}

	/** An approval of a card that carries its own race, and with a refusal the word it is refused by. */
	private String approved(long card) {
		try {
			MockHttpServletResponse answer = http.perform(post("/api/verification/" + card + "/decision").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content(TheRunHeSaw.beside(db, card, "{\"approved\": true}"))).andReturn().getResponse();

			return ("HTTP " + answer.getStatus() + " "
					+ new ObjectMapper().readTree(answer.getContentAsString()).path("reason").asString("")).strip();
		} catch (Exception thrown) {
			return named(thrown);
		}
	}

	private List<String> resultsOf(long member) {
		return db.sql("select distance_km::float8 || ' km, +' || ascent_m || ' -' || descent_m || ', ' || seconds || ' s, '"
						+ " || coalesce(points::text, 'none') from result where competitor_id = ? order by race_id")
				.param(member).query(String.class).list();
	}

	private long toldOf(long member, String subject) {
		return told(member).stream().filter(subject::equals).count();
	}

	private static Consumer<JdbcClient> holdingWhatHeSentIn(long member) {
		return holding -> holding.sql("select id from result_submission where competitor_id = ? for update").param(member)
				.query(Long.class).list();
	}

	/** Who writes a run of his on the race, each by its own door. */
	enum Writes {
		THE_SAVE, THE_PENCIL, AN_APPROVAL_OF_A_DESCRIBED_RUN, AN_APPROVAL_FROM_THE_CALENDAR, AN_APPROVAL_OF_A_CORRECTION
	}

	/**
	 * A RACE CORRECTED WHILE A RUN OF HIS IS BEING WRITTEN ON IT: IN BOTH ORDERS THE RUN ENDS AT THE RACE AS CORRECTED, AT
	 * THE TIME THE WRITER GAVE AND AT THE POINTS OF THE TWO TOGETHER. Read plainly, the run stayed at 10 km and 7,03 points
	 * on a race of 12, or the recount wrote the old time back over a new one. Every door that writes a run, and each of the
	 * three figures a race of a length fixes.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = ';', value = {
			"THE_SAVE; 12.00; 50; 50; 12 km, +50 -50, 3400 s, 12.57",
			"THE_SAVE; 10.00; 400; 50; 10 km, +400 -50, 3400 s, 11.75",
			"THE_SAVE; 10.00; 50; 400; 10 km, +50 -400, 3400 s, 8.71",
			"THE_PENCIL; 12.00; 50; 50; 12 km, +50 -50, 3400 s, 12.57",
			"AN_APPROVAL_OF_A_DESCRIBED_RUN; 12.00; 50; 50; 12 km, +50 -50, 3500 s, 11.61",
			"AN_APPROVAL_FROM_THE_CALENDAR; 12.00; 50; 50; 12 km, +50 -50, 3400 s, 12.57",
			"AN_APPROVAL_OF_A_CORRECTION; 12.00; 50; 50; 12 km, +50 -50, 3400 s, 12.57"})
	void aRunWrittenWhileItsRaceIsCorrectedIsCountedAtTheRaceAsCorrected(Writes door, String km, int ascent, int descent,
			String ends) throws Exception {
		for (boolean theRunFirst : new boolean[] {true, false}) {
			long he = member("Mera", "Trke", "M", true);
			holds2027(he);
			long race = aRaceOf2027("red-kljuceva-mera-" + theRunFirst);
			aResult(race, member("Vec", "Trcao", "M", true), 3000, 5);
			long result = door == Writes.THE_PENCIL || door == Writes.AN_APPROVAL_OF_A_CORRECTION
					? aResult(race, he, 3600, 6.01) : 0;
			long card = switch (door) {
				case AN_APPROVAL_OF_A_DESCRIBED_RUN -> waits(Card.A_RUN, he, race);
				case AN_APPROVAL_FROM_THE_CALENDAR -> aRunFromTheCalendarWaits(race, he, 3400, null);
				case AN_APPROVAL_OF_A_CORRECTION -> aRunFromTheCalendarWaits(race, he, 3400, result);
				default -> 0;
			};
			Callable<String> writes = () -> switch (door) {
				case THE_SAVE -> saved(race, he, 3400);
				case THE_PENCIL -> corrected(race, result, 3400);
				case AN_APPROVAL_OF_A_DESCRIBED_RUN -> decided(Card.A_RUN, card, true, race);
				default -> approved(card);
			};
			Callable<String> corrects = () -> theRaceBecomes(race, km, ascent, descent);

			/* An approval writes no message before it commits, so one that is first is stopped at what he sent in. */
			Came came = overlapped(theRunFirst && card != 0 ? holdingWhatHeSentIn(he) : holdingTheTable("message"),
					theRunFirst ? writes : corrects, theRunFirst ? corrects : writes);

			came.assertNoDeadlock();
			assertThat(List.of(came.first(), came.second())).as("the run first: " + theRunFirst)
					.allMatch(one -> one.startsWith("HTTP 20"));
			assertThat(resultsOf(he)).as("the run first: " + theRunFirst).containsExactly(ends);
		}
	}

	/**
	 * AND WHAT AN EDIT REFUSES ONCE A RUN IS COUNTED IT REFUSES WHEN THE RUN IS BEING COUNTED AT THIS INSTANT: another kind
	 * of the race, its event made one that is not scored, and its event moved into another year. Asked before the race was
	 * held, each of the three found no run, went through, and left a run with the points of a race that was no longer that.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"THE_KIND_OF_THE_RACE", "THE_KIND_OF_THE_EVENT", "THE_YEAR_OF_THE_EVENT"})
	void anEditThatWouldStrandARunIsRefusedWhileTheRunIsBeingWritten(String what) throws Exception {
		long he = member("Vrsta", "Trke", "M", true);
		holds2027(he);
		long race = aRaceOf2027("red-kljuceva-vrsta");
		String event = "/api/events/" + db.sql("select event_id from race where id = ?").param(race).query(Long.class).single();
		long town = db.sql("select geonames_id from place where rank = 1").query(Long.class).single();

		Came came = overlapped(holdingTheTable("message"), () -> saved(race, he, 3400), () -> switch (what) {
			case "THE_KIND_OF_THE_RACE" -> theRaceBecomes(race, "time", "\"limitSeconds\": 3600, \"ascentM\": 50,"
					+ " \"descentM\": 50");
			default -> sent(put(event).with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
					.contentType(MediaType.APPLICATION_JSON).content("{\"name\": \"Trka reda kljuceva\", \"date\": \""
							+ ("THE_YEAR_OF_THE_EVENT".equals(what) ? "2028-01-05" : "2027-05-01") + "\", \"kind\": \""
							+ ("THE_KIND_OF_THE_EVENT".equals(what) ? "unscored" : "race") + "\", \"placeId\": " + town
							+ "}"));
		});

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 201", "HTTP 409"));
		assertThat(db.sql("select r.kind || ' ' || r.date || ' ' || e.kind from race r join btl_event e on e.id = r.event_id"
				+ " where r.id = ?").param(race).query(String.class).single()).isEqualTo("length 2027-05-01 race");
		assertThat(resultsOf(he)).containsExactly("10 km, +50 -50, 3400 s, 7.03");
	}

	/**
	 * A RACE THAT GOES, BY ITSELF OR WITH ITS EVENT, WHILE A RUN IS BEING WRITTEN ON IT: whoever is second is answered what
	 * he would be a moment later and never 500. A run from the calendar and a correction go with the race, card and all; a
	 * described run stays and is answered that the race it was put on is not there.
	 */
	@ParameterizedTest
	@CsvSource({"races,THE_SAVE,HTTP 404", "events,THE_SAVE,HTTP 404",
			"races,AN_APPROVAL_FROM_THE_CALENDAR,HTTP 409 O stavci je već odlučeno.",
			"events,AN_APPROVAL_FROM_THE_CALENDAR,HTTP 409 O stavci je već odlučeno.",
			"races,AN_APPROVAL_OF_A_CORRECTION,HTTP 409 O stavci je već odlučeno.", "races,AN_APPROVAL_OF_A_DESCRIBED_RUN,HTTP 400",
			"events,AN_APPROVAL_OF_A_DESCRIBED_RUN,HTTP 400"})
	void aRaceDeletedWhileARunIsWrittenOnIt(String what, Writes door, String behindTheDeletion) throws Exception {
		for (boolean theRunFirst : new boolean[] {true, false}) {
			long he = member("Trka", "Odlazi", "M", true);
			holds2027(he);
			long race = aRaceOf2027("red-kljuceva-trka-odlazi-" + theRunFirst);
			long event = db.sql("select event_id from race where id = ?").param(race).query(Long.class).single();
			db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
					+ " values (?, 'Petica', false, date '2027-05-01', 'length', 0, 5.00, 0, 0)").param(event).update();
			long before = aResult(race, member("Vec", "Trcao", "M", true), 3000, 5);
			long card = switch (door) {
				case AN_APPROVAL_OF_A_DESCRIBED_RUN -> waits(Card.A_RUN, he, race);
				case AN_APPROVAL_FROM_THE_CALENDAR -> aRunFromTheCalendarWaits(race, he, 3400, null);
				case AN_APPROVAL_OF_A_CORRECTION ->
						aRunFromTheCalendarWaits(race, he, 3400, aResult(race, he, 3600, 6.01));
				default -> 0;
			};
			Callable<String> writes = () -> switch (door) {
				case THE_SAVE -> saved(race, he, 3400);
				case AN_APPROVAL_OF_A_DESCRIBED_RUN -> decided(Card.A_RUN, card, true, race);
				default -> approved(card);
			};
			Callable<String> goes = () -> sent(delete("/api/" + what + "/" + ("races".equals(what) ? race : event))
					.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)));
			Consumer<JdbcClient> stop = !theRunFirst
					? holding -> holding.sql("select id from result where id = ? for update").param(before).query(Long.class)
							.single()
					: card != 0 ? holdingWhatHeSentIn(he) : holdingTheTable("message");

			Came came = overlapped(stop, theRunFirst ? writes : goes, theRunFirst ? goes : writes);

			came.assertNoDeadlock();
			assertThat(came).as("the run first: " + theRunFirst).isEqualTo(theRunFirst
					? new Came(door == Writes.THE_SAVE ? "HTTP 201" : "HTTP 200", "HTTP 204")
					: new Came("HTTP 204", behindTheDeletion));
			assertThat(resultsOf(he)).as("a result stands on a race that is gone").isEmpty();
		}
	}

	/**
	 * HE CORRECTS A RESULT WHILE AN EARLIER CORRECTION OF IT IS BEING APPROVED: the message of the second names the figures
	 * the approval left, and not the ones it replaced (review of PR 989, N2).
	 */
	@Test
	void anApprovalOfHisCorrectionFirstAndAnotherCorrectionOfItBehindIt() throws Exception {
		long he = member("Ispravlja", "Dvaput", "M", true);
		holds2027(he);
		account("ispravlja-dvaput@primer.rs", he, "competitor", NOW);
		long race = aRaceOf2027("red-kljuceva-ispravlja-dvaput");
		long result = aResult(race, he, 3600, 6.01);
		long card = aRunFromTheCalendarWaits(race, he, 3400, result);
		String session = sessionOf("ispravlja-dvaput@primer.rs");

		Came came = overlapped(holdingTheTable("verification_lock"), () -> approved(card),
				() -> sent(aCorrectionOfHis(result, session, 3300)));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 200"));
		assertThat(db.sql("select body from message where to_id = ? order by id desc limit 1").param(he)
				.query(String.class).single()).contains("55:00", "56:40").doesNotContain("1:00:00");
	}

	/**
	 * HE CORRECTS A RESULT HE IS TAKING AWAY AT THIS INSTANT: the correction is answered as for a result that is not there,
	 * and was a 500 out of the key it names the result by (review of PR 989, N3).
	 */
	@Test
	void hisTakingAResultAwayFirstAndACorrectionOfItBehindIt() throws Exception {
		long he = member("Skida", "Pa Ispravlja", "M", true);
		holds2027(he);
		account("skida-pa-ispravlja@primer.rs", he, "competitor", NOW);
		long race = aRaceOf2027("red-kljuceva-skida-pa-ispravlja");
		long result = aResult(race, he, 3600, 6.01);
		String session = sessionOf("skida-pa-ispravlja@primer.rs");

		Came came = overlapped(holdingTheTable("message"),
				() -> sent(delete("/api/results/" + result).with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))),
				() -> sent(aCorrectionOfHis(result, session, 3300)));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 404"));
	}

	/**
	 * A RUN AND A CORRECTION OF HIS SENT TOGETHER, EACH WITH A PICTURE: the two take the turn of his pictures and his row
	 * in one order, so neither is left holding what the other waits for.
	 */
	@Test
	void aRunAndACorrectionOfHisEachWithAPictureBothGoThrough() throws Exception {
		long he = member("Dve", "Slike", "M", true);
		holds2027(he);
		account("dve-slike@primer.rs", he, "competitor", NOW);
		long race = aRaceOf2027("red-kljuceva-dve-slike");
		long result = aResult(race, he, 3600, 6.01);

		/* The turn is keyed by the member; a result whose key happened to be his would hide a turn keyed by it. */
		if (result == he) {
			db.sql("delete from result where id = ?").param(result).update();
			result = aResult(race, he, 3600, 6.01);
		}

		long hisResult = result;
		long another = aRaceOf2027("red-kljuceva-dve-slike-druga");
		String session = sessionOf("dve-slike@primer.rs");
		byte[] picture = aPicture();

		Came came = overlapped(
				holding -> holding.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))::text")
						.param("proof-picture:" + he).query(String.class).single(),
				() -> sent(multipart("/api/results")
						.part(new MockPart("run", ("{\"raceId\": " + another + ", \"seconds\": 3500, \"link\": \"\", \"comment\": \"Sat\"}")
								.getBytes(StandardCharsets.UTF_8)))
						.file(new MockMultipartFile("picture", "sat.jpg", "image/jpeg", picture)).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session))),
				() -> sent(multipart(HttpMethod.PUT, "/api/results/" + hisResult)
						.part(new MockPart("run", "{\"seconds\": 3300, \"link\": \"\", \"comment\": \"Sat\"}".getBytes(StandardCharsets.UTF_8)))
						.file(new MockMultipartFile("picture", "sat.jpg", "image/jpeg", picture)).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session))));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 201", "HTTP 200"));
	}

	private RequestBuilder aCorrectionOfHis(long result, String session, int seconds) {
		return put("/api/results/" + result).with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"seconds\": " + seconds + ", \"link\": \"https://primer.rs/ispravka\"}");
	}

	/**
	 * THE RACE BEFORE THE MEMBER, AT THE EDIT AND AT THE DOORS THAT WRITE A RUN, FOR A MEMBER WHO ALREADY RAN IT (review of
	 * PR 980, round 2, N3: each of the three could be turned round with every case green). The case holds the race: held
	 * {@code for update}, the edit and then the door stand on it, and a door that took him first closes the circle when the
	 * edit is let go; held {@code for share}, the door goes past the waiting edit, and an edit that took him before the
	 * race closes it.
	 */
	@ParameterizedTest
	@CsvSource({"THE_SAVE,update", "THE_SAVE,share", "AN_APPROVAL_OF_A_CORRECTION,update",
			"AN_APPROVAL_OF_A_CORRECTION,share"})
	void theRaceIsTakenBeforeTheMemberWhoRanIt(Writes door, String held) throws Exception {
		long he = member("Vec", "Na Trci", "M", true);
		holds2027(he);
		long race = aRaceOf2027("red-kljuceva-vec-na-trci");
		long result = aResult(race, he, 3600, 6.01);
		long card = door == Writes.THE_SAVE ? 0 : aRunFromTheCalendarWaits(race, he, 3400, result);

		Came came = overlapped(holding -> holding.sql("select id from race where id = ? for " + held).param(race)
						.query(Long.class).single(),
				() -> theRaceBecomes(race, "12.00", 50, 50),
				() -> door == Writes.THE_SAVE ? saved(race, he, 3400) : approved(card));

		came.assertNoDeadlock();
		assertThat(came.first()).isEqualTo("HTTP 200");
		assertThat(came.second()).startsWith("HTTP ").doesNotStartWith("HTTP 5");
	}

	/**
	 * A RUN HE DESCRIBED APPROVED ONTO AN EVENT THAT IS THERE, A PAYMENT OF HIS AND AN EDIT OF A RACE OF THAT EVENT HE RAN:
	 * the approval holds the event before him, as the edit does. Held after him and after the card, the edit held the
	 * event and waited for his row behind the payment, the payment behind the approval, and the approval for the event
	 * (review of PR 980, round 2, N1: 500).
	 */
	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void anApprovalOfADescribedRunOntoAnEventAPaymentAndAnEditOfItsRaceAllGoThrough(boolean byItsName)
			throws Exception {
		long he = member("Tri", "Zahteva", "M", true);
		holds2027(he);
		long race = aRace("red-kljuceva-tri-zahteva");
		long event = db.sql("select event_id from race where id = ?").param(race).query(Long.class).single();
		db.sql("update btl_event set slug = ? where id = ?").params(EventAddress.of("Trka reda kljuceva",
				LocalDate.of(2026, 5, 1)), event).update();
		events.add(EventAddress.of("Trka reda kljuceva", LocalDate.of(2026, 5, 1)));
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds, points)"
				+ " values (?, ?, date '2026-05-01', 10.00, 50, 50, 3600, 6.01)").params(he, race).update();
		long card = waits(Card.A_RUN, he, race);
		ExecutorService three = Executors.newFixedThreadPool(3);

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select id from verification where id = ? for update").param(card).query(Long.class).single();
			/* AND ANOTHER WRITE OF HIS, as hard as a save holds him: the payment waits behind it, and the edit behind
			   the payment. */
			holding.db().sql("select id from competitor where id = ? for no key update").param(he).query(Long.class)
					.single();
			Future<String> approval = three.submit(() -> sent(post("/api/verification/" + card + "/decision").with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content(TheRunHeSaw.beside(db, card, "{\"approved\": true, \"newRace\": {" + (byItsName
							? "\"eventName\": \"Trka reda kljuceva\"" : "\"eventId\": " + event)
							+ ", \"raceName\": \"Opisana\", \"raceKind\": \"length\"}}"))));
			stoppedOrAnswered(holding, 1, approval);
			Future<String> payment = three.submit(() -> paid(he));
			stoppedOrAnswered(holding, 2, payment);
			Future<String> edit = three.submit(() -> sent(put("/api/races/" + race).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"name\": \"Desetka reda kljuceva\", \"renamed\": false, \"date\": \"2026-05-01\","
							+ " \"kind\": \"length\", \"distanceKm\": 12.00, \"ascentM\": 50, \"descentM\": 50"
							+ ", \"startTime\": \"\", \"cutoffSeconds\": 0}")));
			stoppedOrAnswered(holding, 3, edit);
			holding.commit();

			assertThat(List.of(approval.get(60, TimeUnit.SECONDS), payment.get(60, TimeUnit.SECONDS),
					edit.get(60, TimeUnit.SECONDS))).containsExactly("HTTP 200", "HTTP 201", "HTTP 200");
		} finally {
			three.shutdownNow();
		}
	}

	private static final String THE_CATEGORY_CLOSED = "Početnička kategorija ti je zatvorena";

	/**
	 * TWO WRITES THAT ONLY TOGETHER CARRY HIM OVER THE THRESHOLD, ON TWO RACES AT ONE INSTANT, TELL HIM ONCE THAT THE
	 * BEGINNERS' CATEGORY IS CLOSED (finding 2 of the review of PR 980). Each asks whether it is open before it writes and
	 * after; neither seeing the other, each found it open and nobody told him.
	 */
	@ParameterizedTest
	@CsvSource({"THE_SAVE,THE_SAVE", "THE_SAVE,THE_PENCIL", "THE_PENCIL,THE_SAVE", "THE_PENCIL,THE_PENCIL",
			"THE_SAVE,AN_APPROVAL_OF_A_CORRECTION", "THE_SAVE,AN_APPROVAL_OF_A_DESCRIBED_RUN", "THE_SAVE,THE_RECOUNT",
			"THE_RECOUNT,THE_SAVE"})
	void twoWritesThatTogetherPassTheThresholdTellHimTheCategoryClosed(String first, String second) throws Exception {
		long he = member("Prelazi", "Prag", "M", true);
		holds2027(he);
		List<Callable<String>> both = new ArrayList<>();

		for (String one : List.of(first, second)) {
			long race = aRaceOf2027("red-kljuceva-prag-" + both.size());

			both.add(switch (one) {
				case "THE_SAVE" -> () -> saved(race, he, 3300);
				case "THE_PENCIL" -> {
					long result = aResult(race, he, 9000, 0.4);

					yield () -> corrected(race, result, 3300);
				}
				case "THE_RECOUNT" -> {
					aResult(race, he, 3400, 7.03);

					yield () -> theRaceBecomes(race, "10.50", 50, 50);
				}
				case "AN_APPROVAL_OF_A_DESCRIBED_RUN" -> {
					long card = waits(Card.A_RUN, he, race);

					yield () -> decided(Card.A_RUN, card, true, race);
				}
				default -> {
					long card = aRunFromTheCalendarWaits(race, he, 3300, aResult(race, he, 9000, 0.4));

					yield () -> approved(card);
				}
			});
		}

		Came came = overlapped(holdingTheTable("message"), both.getFirst(), both.getLast());

		came.assertNoDeadlock();
		assertThat(List.of(came.first(), came.second())).allMatch(one -> one.startsWith("HTTP 20"));
		assertThat(db.sql("select sum(points) from result where competitor_id = ?").param(he).query(Double.class).single())
				.as("the two do not pass the threshold together, so this measures nothing").isGreaterThan(12);
		assertThat(toldOf(he, THE_CATEGORY_CLOSED)).as("times he was told his category is closed").isEqualTo(1);
	}

	/**
	 * AND A RUN HE DESCRIBED HOLDS HIM AS HARD AS THE OTHERS ONCE IT IS BEING COUNTED, though only for his key before that:
	 * asked of the lock itself, at the result the approval is about to write, because which of two writers asks about the category
	 * last is luck once both are let go.
	 */
	@Test
	void anApprovalOfADescribedRunHoldsHimAsASaveDoesWhileItCountsTheRun() throws Exception {
		long he = member("Opisan", "Drzi", "M", true);
		holds2027(he);
		long race = aRaceOf2027("red-kljuceva-opisan-drzi");
		long card = waits(Card.A_RUN, he, race);
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction atTheResult = new AHeldTransaction(pool)) {
			holdingTheTable("result").accept(atTheResult.db());

			List<Future<String>> deciding = List.of(requests.submit(() -> decided(Card.A_RUN, card, true, race)));
			atTheResult.untilBehind(1, deciding);

			assertThat(whatIsLeftOf(he)).as("the locks left on him").isEqualTo("key share");
			atTheResult.commit();

			assertThat(deciding.getFirst().get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
		} finally {
			requests.shutdownNow();
		}
	}

	/** AND TWO RESULTS TAKEN AWAY AT ONE INSTANT TELL HIM ONCE THAT IT IS OPEN AGAIN, not once each. */
	@Test
	void twoResultsTakenAwayAtOneInstantTellHimOnceThatTheCategoryIsOpenAgain() throws Exception {
		long he = member("Vraca", "Prag", "M", true);
		holds2027(he);
		long one = aRaceOf2027("red-kljuceva-prag-nazad-1");
		long other = aRaceOf2027("red-kljuceva-prag-nazad-2");
		long first = aResult(one, he, 3000, 9);
		long second = aResult(other, he, 3000, 9);

		Came came = overlapped(holdingTheTable("message"), () -> takenAway(one, first), () -> takenAway(other, second));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 204", "HTTP 204"));
		assertThat(toldOf(he, "Početnička kategorija ti je ponovo otvorena")).isEqualTo(1);
	}

	/**
	 * AN IMPORT WRITTEN BY HAND IN SQL HOLDS NOBODY, so its row can appear between the judging of a save and its writing
	 * (finding 3 of the review of PR 980). The save answers what the row would have been told a moment later, and nothing of
	 * it is left, not even the member it had written already.
	 */
	@Test
	void aSaveThatMeetsAResultWrittenByHandAtThisInstantIsRefusedAsAWhole() throws Exception {
		long other = member("Upisan", "Prvi", "M", true);
		long he = member("Rucni", "Uvoz", "M", true);
		holds2027(other);
		holds2027(he);
		long race = aRaceOf2027("red-kljuceva-rucni-uvoz");

		Came came = overlapped(holding -> holding.sql("insert into result (competitor_id, race_id, race_date, distance_km,"
						+ " ascent_m, descent_m, seconds, points) values (?, ?, date '2027-05-01', 10, 50, 50, 3000, 5)")
				.params(he, race).update(), () -> {
					try {
						MockHttpServletResponse refused = http.perform(post("/api/races/" + race + "/results").with(csrf())
								.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
								.content("{\"rows\": [{\"memberNumber\": \"" + numberOf(other)
										+ "\", \"seconds\": 3600}, {\"memberNumber\": \"" + numberOf(he)
										+ "\", \"seconds\": 3600}]}"))
								.andReturn().getResponse();

						return refused.getStatus() + " "
								+ new ObjectMapper().readTree(refused.getContentAsString()).path("rows");
					} catch (Exception thrown) {
						return named(thrown);
					}
				}, () -> "nobody");

		assertThat(came.first()).as("the second row is the one it names").isEqualTo("400 [{\"row\":1,\"reason\":\""
				+ ResultsByTheLeagueApi.HE_HAS_A_RESULT_ON_THIS_RACE + "\"}]");
		assertThat(resultsOf(he)).containsExactly("10 km, +50 -50, 3000 s, 5.00");
		assertThat(resultsOf(other)).as("half of a refused save was left").isEmpty();
		assertThat(told(other)).isEmpty();
	}

	/**
	 * HIS DELETION AND WHOEVER WRITES OVER A RESULT OF HIS THAT STANDS: the pencil, and a correction of the race that counts
	 * it again. Both took the result and then named him in a message, and his deletion holds him and takes his results.
	 */
	@ParameterizedTest
	@CsvSource({"true,HTTP 404", "false,HTTP 200"})
	void theDeletionOfAMemberAndAWriteOverAResultOfHis(boolean thePencil, String behindTheDeletion) throws Exception {
		for (boolean theDeletionFirst : new boolean[] {true, false}) {
			long gone = member("Odlazi", "Sa Rezultatom", "M", true);
			String email = "odlazi-sa-rezultatom-" + thePencil + "-" + theDeletionFirst + "@primer.rs";
			holds2027(gone);
			account(email, gone, "competitor", NOW);
			sessionOf(email);
			long race = aRaceOf2027("red-kljuceva-odlazi-sa-rezultatom-" + theDeletionFirst);
			long result = aResult(race, gone, 3600, 6.01);
			Callable<String> writes = () -> thePencil ? corrected(race, result, 3400) : theRaceBecomes(race, "12.00", 50, 50);
			Callable<String> deletes = () -> deletedByTheAdministration(gone);

			Came came = overlapped(theDeletionFirst ? holdingTheSessionOf(gone) : holdingTheTable("message"),
					theDeletionFirst ? deletes : writes, theDeletionFirst ? writes : deletes);

			came.assertNoDeadlock();
			assertThat(came).as("the deletion first: " + theDeletionFirst).isEqualTo(theDeletionFirst
					? new Came("HTTP 204", behindTheDeletion)
					: new Came(thePencil ? "HTTP 204" : "HTTP 200", "HTTP 204"));
			assertThat(stands(gone)).isFalse();
		}
	}

	/**
	 * HE TAKES HIS OWN RESULT AWAY WHILE A CORRECTION OF IT IS BEING APPROVED: the removal takes the correction and its card
	 * with the result, and the approval holds the card and writes the result. He is held first by both.
	 */
	@Test
	void anApprovalOfHisCorrectionFirstAndHisTakingTheResultAwayBehindIt() throws Exception {
		long he = member("Skida", "Rezultat", "M", true);
		holds2027(he);
		account("skida-rezultat@primer.rs", he, "competitor", NOW);
		long race = aRaceOf2027("red-kljuceva-skida-rezultat");
		long result = aResult(race, he, 3600, 6.01);
		long card = aRunFromTheCalendarWaits(race, he, 3400, result);

		/* The approval stops with the card in its hand and the result still to be written. */
		Came came = overlapped(holdingTheTable("verification_lock"), () -> approved(card), () -> sent(delete("/api/results/" + result)
				.with(csrf()).cookie(new Cookie(SessionCookie.NAME, sessionOf("skida-rezultat@primer.rs")))));

		came.assertNoDeadlock();
		assertThat(came).isEqualTo(new Came("HTTP 200", "HTTP 204"));
		assertThat(resultsOf(he)).isEmpty();

		/* The message of the removal names the figures as the approval left them, and not the ones it replaced. */
		assertThat(db.sql("select body from message where to_id = ? order by id desc limit 1").param(he)
				.query(String.class).single()).contains("56:40").doesNotContain("1:00:00");
	}

	/**
	 * A RUN SENT IN FROM THE CALENDAR, AND A CORRECTION OF A RESULT, WHILE THE DAY OF THE RACE IS BEING MOVED: in both
	 * orders both go through, and what waits names the race on its new day. Read before the race was held, the run was
	 * written with the old day and the database refused it, which was a 500.
	 */
	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void aRunSentWhileTheDayOfItsRaceIsMovedIsWrittenOnTheRaceAsMoved(boolean aCorrection) throws Exception {
		for (boolean theRunFirst : new boolean[] {true, false}) {
			long he = member("Dan", "Trke", "M", true);
			holds2027(he);
			String email = "dan-trke-" + aCorrection + "-" + theRunFirst + "@primer.rs";
			account(email, he, "competitor", NOW);
			String session = sessionOf(email);
			long race = aRaceOf2027("red-kljuceva-dan-" + aCorrection + "-" + theRunFirst);
			long before = aResult(race, member("Vec", "Trcao", "M", true), 3000, 5);
			long result = aCorrection ? aResult(race, he, 3600, 6.01) : 0;
			Callable<String> sends = () -> sent((aCorrection ? put("/api/results/" + result) : post("/api/results"))
					.with(csrf()).cookie(new Cookie(SessionCookie.NAME, session)).contentType(MediaType.APPLICATION_JSON)
					.content("{" + (aCorrection ? "" : "\"raceId\": " + race + ", ")
							+ "\"seconds\": 3400, \"link\": \"https://primer.rs/dan\"}"));
			Callable<String> moves = () -> sent(put("/api/races/" + race).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content("{\"name\": \"Desetka reda kljuceva\", \"renamed\": false, \"date\": \"2027-04-30\","
							+ " \"kind\": \"length\", \"distanceKm\": 10.00, \"ascentM\": 50, \"descentM\": 50"
							+ ", \"startTime\": \"\", \"cutoffSeconds\": 0}"));
			Consumer<JdbcClient> stop = theRunFirst ? holdingTheTable("result_submission")
					: holding -> holding.sql("select id from result where id = ? for update").param(before)
							.query(Long.class).single();

			Came came = overlapped(stop, theRunFirst ? sends : moves, theRunFirst ? moves : sends);

			came.assertNoDeadlock();
			String sentIn = aCorrection ? "HTTP 200" : "HTTP 201";
			assertThat(came).as("the run first: " + theRunFirst)
					.isEqualTo(theRunFirst ? new Came(sentIn, "HTTP 200") : new Came("HTTP 200", sentIn));
			assertThat(db.sql("select race_date::text from result_submission where competitor_id = ?").param(he)
					.query(String.class).single()).isEqualTo("2027-04-30");
		}
	}

	/**
	 * AN ACCOUNT DELETED AFTER THE LETTER OF THE COLUMN AKCIJE FOUND IT AND BEFORE IT IS HELD: the row offers no letter,
	 * and that is what is answered.
	 */
	@Test
	void aLetterWhoseAccountGoesWhileItIsBeingSentIsRefusedAndNotAServerError() throws Exception {
		long he = member("Pismo", "Bez Naloga", "M", true);
		account("pismo-bez-naloga@primer.rs", he, "competitor", NOW);

		Came came = overlapped(holding -> holding.sql("delete from account where email = 'pismo-bez-naloga@primer.rs'")
						.update(),
				() -> sent(post("/api/roster/" + he + "/letter").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
						.content("{\"kind\": \"reminder\", \"lastSent\": null}")),
				() -> "nothing else");

		assertThat(came.first()).isEqualTo("HTTP 409");
	}

	/** AND WHILE THE LETTER IS BEING WRITTEN OUT THE ACCOUNT IS HELD, so it does not go in the middle of it. */
	@Test
	void theAccountIsHeldWhileItsLetterIsWrittenOut() throws Exception {
		long he = member("Pismo", "Drzi Nalog", "M", true);
		account("pismo-drzi-nalog@primer.rs", he, "competitor", NOW);
		long account = db.sql("select id from account where email = 'pismo-drzi-nalog@primer.rs'").query(Long.class)
				.single();
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("lock table price_row in access exclusive mode").update();
			/* No relay listens in this class, so the send itself fails, after everything this case asks about. */
			Future<?> letter = one.submit(() -> {
				try {
					letters.remind(account);
				} catch (MailException noRelayInThisCase) {
					return;
				}
			});
			holding.untilBehind(1, List.of(letter));

			assertThat(db.sql("select id from account where id = ? for update skip locked").param(account)
					.query(Long.class).list()).as("the account is free to be deleted").isEmpty();

			holding.commit();
			assertThatCode(() -> letter.get(30, TimeUnit.SECONDS)).doesNotThrowAnyException();
		} finally {
			one.shutdownNow();
		}
	}

	/**
	 * THE SAVE AND THE RECOUNT OF A RACE TAKE THEIR MEMBERS BY THEIR KEYS. Each is stopped at the member with the smaller
	 * key, which this case holds, and the one with the larger is then asked for with {@code nowait}: free, because he comes
	 * after. Taken the other way round he would be held already, and that is an error at once and not a wait.
	 */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aSaveAndARecountTakeTheirMembersInTheOrderOfTheirKeys(boolean theSave) throws Exception {
		long smaller = member("Manji", "Kljuc", "M", true);
		long larger = member("Veci", "Kljuc", "M", true);
		long race = aRaceOf2027("red-kljuceva-po-kljucevima");
		holds2027(smaller);
		holds2027(larger);

		if (!theSave) {
			aResult(race, larger, 3600, 6.01);
			aResult(race, smaller, 3600, 6.01);
		}

		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction atTheSmaller = new AHeldTransaction(pool); AHeldTransaction asks = new AHeldTransaction(pool)) {
			holdingTheRowOf(smaller).accept(atTheSmaller.db());

			Future<String> request = requests.submit(() -> theSave ? theLeagueSavesResultsOf(race, larger, smaller)
					: theRaceBecomes(race, "12.00", 50, 50));
			stoppedOrAnswered(atTheSmaller, 1, request);

			assertThatCode(() -> asks.db().sql("select id from competitor where id = ? for update nowait").param(larger)
					.query(Long.class).single()).as("the member with the larger key was taken first")
					.doesNotThrowAnyException();
			asks.commit();
			atTheSmaller.commit();

			assertThat(request.get(30, TimeUnit.SECONDS)).isEqualTo(theSave ? "HTTP 201" : "HTTP 200");
		} finally {
			requests.shutdownNow();
		}
	}
}
