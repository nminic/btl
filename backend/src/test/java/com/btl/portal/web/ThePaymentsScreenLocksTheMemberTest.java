package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE PAYMENTS SCREEN TAKES THE MEMBER'S ACCOUNT AND HIS ROW BEFORE IT READS HIS MONEY, AS A CHANGE ON HIS ROW AND
 * {@code PUT /api/me} DO, SO THE THREE OF THEM TAKE TURNS.
 *
 * <p><b>Two facts that lived in two places with nothing between them</b> (security review of PR 568,
 * 18.10.2026, recorded as reasoning and measured here): which MONEY a member is billed in and what his
 * book holds. {@link MeWriteApi} restates the book when he changes country (PDL 26); {@link
 * PaymentApi} reads the money first and the book afterwards and, with no lock on his row, could read
 * the book the restatement had already emptied or spend out of a book the restatement had already
 * read. The route that recorded a payment on the member's row (until 22.12.2026, when the two became one)
 * took {@code select ... for update} on the row first; this screen did not, so a press there and a press
 * here for one member and one season were not ordered either. The member's own activation on his balance ({@link MyMembershipWriteApi}) reads
 * the same two facts and took no lock either (review of PR 576), so it is measured here the same way.
 *
 * <p><b>NOT {@code @Transactional}, and the order is taken from the lock manager and not from the
 * scheduler</b>: the case holds a lock itself, submits the FIRST request, waits until the lock manager
 * shows it stopped, and only then submits the SECOND. The rows are real commits and {@link
 * #andNothingOfItIsLeftBehind} takes them back out.
 *
 * <p><b>THE ROW CASES HOLD THE MEMBER'S ROW {@code FOR UPDATE}</b> and queue the two presses behind
 * it in the named order; either order ends in one payment and one harmless repeat.
 *
 * <p><b>THE BALANCE CASES STOP THE BOOKING WITHOUT HOLDING HIS ROW.</b> The member was brought in by somebody, so
 * a booking ends by writing the referrer's reward ({@link BalanceBook#aReferralWasActivated}), and the case holds
 * that very reward, written and not committed. Its foreign key takes a {@code for key share} on his row, which stops
 * a {@code for update} on it and nothing weaker, so with no lock of the booking's own the booking has spent his five
 * euro and stands one statement before its end.
 *
 * <p><b>Until 22.12.2026 his change of country then ran to its commit in the middle of the booking,</b> because the
 * booking waited for his row holding nothing of his. Since that day every door that activates holds his ACCOUNT
 * before his row ({@link BalanceBook#holdHisAccountAndTheOlderReferrerFirst}, finding S2 of the review of PR 953),
 * and his change of country holds the same account first ({@link MeWriteApi}), so the change waits for the whole
 * booking and restates a book the booking has finished with. That is what the two balance cases ask of the lock
 * manager, and what the sums of the book say afterwards.
 *
 * <p><b>The row is still what orders two presses for a member with NO account</b> (one the administration entered and
 * who never signed in), so the two presses are measured on both.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ThePaymentsScreenLocksTheMemberTest {

	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	/** Distinct from every other fixture's, on purpose: these rows are committed. */
	private static final String MODERATOR = "uplate-zakljucavanje-moderator@primer.rs";

	private static final String HIS_ACCOUNT = "uplate-zakljucavanje-clan@primer.rs";

	private static final String THE_NUMBER = "000991";

	private static final String HE_BROUGHT_IN_THE_NUMBER = "000992";

	private static final String THE_REFERRER_NUMBER = "000993";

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

	@Autowired
	private TransactionTemplate holdingTheRow;

	private String moderatorCookie;

	private String memberCookie;

	private long moderator;

	private long himself;

	private long hisAccount;

	private long heBroughtIn;

	private long referrer;

	@BeforeEach
	void aModeratorAndAMemberRenewingWithFiveEuroOnHisBook() {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Mira', 'Zakljucana', ?, (select id from role where code = 'moderator'))")
				.param(MODERATOR).update();

		moderator = db.sql("select id from account where email = ?").param(MODERATOR)
				.query(Long.class).single();

		for (String right : List.of("entity:members", "queue:payments")) {
			db.sql("insert into account_admin_right (account_id, right_code) values (?, ?)")
					.params(moderator, right).update();
		}

		moderatorCookie = openedSession(moderator);

		himself = aMember(THE_NUMBER, "0011aabbccdd9e91", "Probni", true);
		heBroughtIn = aMember(HE_BROUGHT_IN_THE_NUMBER, "0011aabbccdd9e92", "Doveden", false);
		referrer = aMember(THE_REFERRER_NUMBER, "0011aabbccdd9e93", "Zavodnik", true);

		db.sql("update competitor set referred_by = ? where id = ?").params(referrer, himself).update();

		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values"
						+ " ('Probni', 'Zakljucan', ?, (select id from role where code = 'competitor'), ?)")
				.params(HIS_ACCOUNT, himself).update();

		hisAccount = db.sql("select id from account where email = ?").param(HIS_ACCOUNT)
				.query(Long.class).single();

		memberCookie = openedSession(hisAccount);

		/* FIVE EURO, because the place of rank one is abroad (the money he is billed in is the euro) and
		   a referral is the one reason a book can be opened with that does not need a payment. */
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values"
						+ " (?, 5, 'EUR', 'referral', ?, timestamptz '2027-10-02 09:00:00+00', 'Neko Ko Je Knjizio')")
				.params(himself, heBroughtIn).update();
	}

	private long aMember(String number, String code, String first, boolean active) {
		long made = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio,"
						+ " profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values (?, ?, 'Zakljucan', 'M', date '1990-05-15',"
						+ " (select id from place where rank = 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(number, first, code).query(Long.class).single();

		/* A MEMBER WHOSE FEE STANDS HOLDS THE SEASON BEING RUN, 2027, so the season on sale is still his to
		   book and he stands as a member while it is booked. */
		if (active) {
			HeldOn.activeAt(db, made, AFTER_THE_FIFTEENTH.atZone(SeasonClock.ZONE));
		}

		return made;
	}

	private String openedSession(long account) {
		SecretToken session = SecretToken.fresh();
		Instant now = clock.instant();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values (?, ?, ?, ?, ?)")
				.params(account, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session.secret();
	}

	/** Real commits, so a real delete, children before parents. */
	@AfterEach
	void andNothingOfItIsLeftBehind() {
		for (long member : new long[] { himself, heBroughtIn, referrer }) {
			db.sql("delete from message where to_id = ?").param(member).update();
			db.sql("delete from membership where competitor_id = ?").param(member).update();
			db.sql("delete from payment where competitor_id = ?").param(member).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(member).update();
			db.sql("delete from balance_promise where competitor_id = ?").param(member).update();
		}

		db.sql("delete from account_session where account_id in (?, ?)").params(moderator, hisAccount).update();
		db.sql("delete from account_admin_right where account_id = ?").param(moderator).update();
		db.sql("delete from account where id in (?, ?)").params(moderator, hisAccount).update();
		db.sql("delete from competitor where id in (?, ?, ?)").params(himself, heBroughtIn, referrer).update();
	}

	/**
	 * HIS CHANGE OF COUNTRY IS SENT WHILE THE SCREEN'S BOOKING IS STOPPED IN THE MIDDLE, and the book must come
	 * out right.
	 *
	 * <p>The interleaving that left the euro book below nought: the unguarded screen has spent his five euro and
	 * not committed, the change of country reads five euro, moves it to six hundred dinars and commits, and the
	 * screen then commits its spend. The euro side sums to minus what the screen spent and the dinar side holds
	 * all of it. With his account held the change waits for the booking, and restates what the booking left.
	 */
	@Test
	void aChangeOfCountrySentInTheMiddleOfABookingWaitsForItAndLeavesNoCurrencyOfHisBookBelowNought()
			throws Exception {

		/* THE REFERRER'S REWARD FOR HIM: the booking's last write is the same row, and `on conflict do
		   nothing` waits for the holder of a conflicting key. */
		List<MockHttpServletResponse> both = hisChangeOfCountryIsSentInTheMiddleOf(
				this::theScreenBooksHimWithHisBalance,
				() -> db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
								+ " referred_competitor_id, occurred_at, recorded_by_name) values"
								+ " (?, 5, 'EUR', 'referral', ?, timestamptz '2027-10-02 09:00:00+00',"
								+ " 'Neko Ko Je Knjizio')")
						.params(referrer, himself).update());

		assertThat(both.get(0).getStatus()).as("the screen's booking").isEqualTo(201);
		assertThat(both.get(1).getStatus()).as("his change of country").isEqualTo(200);

		assertNoCurrencyOfHisBookIsBelowNought();
	}

	/**
	 * THE SAME INTERLEAVING WITH HIS OWN ACTIVATION ON HIS BALANCE ({@code POST /api/me/membership}) in
	 * the place of the screen, which review of PR 576 measured on this branch before
	 * {@link MyMembershipWriteApi} took the lock: 45 euro on the book, the activation spent 35 and
	 * waited on the membership key, his change of country moved the 45, and the book ended {@code referral 5
	 * EUR, referral 40 EUR, membership -35 EUR, conversion -45 EUR, conversion 5400 RSD}.
	 */
	@Test
	void aChangeOfCountrySentInTheMiddleOfHisOwnActivationWaitsForItToo()
			throws Exception {

		db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values"
						+ " (?, 100, 'EUR', 'referral', ?, timestamptz '2027-10-03 09:00:00+00',"
						+ " 'Neko Ko Je Knjizio')")
				.params(himself, referrer).update();

		/* A MEMBERSHIP OF THE SAME SEASON, NOT COMMITTED: the activation reads his invoice and spends his
		   euro first, and its own `insert into membership` then waits on this key. */
		List<MockHttpServletResponse> both = hisChangeOfCountryIsSentInTheMiddleOf(this::heActivatesHimself,
				() -> db.sql("insert into membership (competitor_id, season, basis, decided_by_name,"
								+ " decided_at) values (?, 2028, 'feeExempt', 'Neko Ko Je Drzao', ?)")
						.params(himself, Timestamp.from(AFTER_THE_FIFTEENTH)).update());

		assertThat(both.get(0).getStatus()).as("his activation on his balance").isEqualTo(201);
		assertThat(both.get(1).getStatus()).as("his change of country").isEqualTo(200);

		assertNoCurrencyOfHisBookIsBelowNought();
		assertThat(db.sql("select count(*) from membership where competitor_id = ? and season = 2028"
						+ " and basis = 'balance'")
				.param(himself).query(Long.class).single()).isOne();
	}

	/**
	 * TWO PRESSES ON THE SCREEN ITSELF, queued behind a held row: one books and the other is the
	 * harmless repeat. The case a lock weaker than {@code for update} fails on its status: with
	 * {@code for share} the two take the share together and each waits on the other's upgrade, so the
	 * second is answered 500 ({@code deadlock detected}).
	 *
	 * <p>For a member with an account the account orders them before the row is reached; for one with none the row
	 * is the only thing that does, so the case is asked of both.
	 */
	@ParameterizedTest(name = "he has an account: {0}")
	@ValueSource(booleans = {true, false})
	void twoPressesOnTheScreenAtOnceBookOnePaymentAndTheSecondIsTheRepeat(boolean anAccount) throws Exception {
		if (!anAccount) {
			db.sql("update account set competitor_id = null where id = ?").param(hisAccount).update();
		}

		List<MockHttpServletResponse> both = inThisOrder("for update",
				this::theScreenBooksHimWithHisBalance, this::theScreenBooksHimWithHisBalance);

		assertThat(both.stream().map(MockHttpServletResponse::getStatus).sorted().toList())
				.as("the second press on the screen was answered with a fault, or both booked him")
				.containsExactly(200, 201);

		assertThat(db.sql("select count(*) from payment where competitor_id = ? and season = 2028")
				.param(himself).query(Long.class).single()).isOne();
		assertThat(db.sql("select count(*) from message where to_id = ?")
				.param(himself).query(Long.class).single())
				.as("the member was told twice about one payment")
				.isOne();
	}

	/** TWO ACTIVATIONS ON HIS OWN BALANCE AT ONCE: one lets him in and the other is told he is a member. */
	@Test
	void twoActivationsOnHisBalanceAtOnceLetHimInOnceAndTheSecondIsRefused() throws Exception {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values"
						+ " (?, 100, 'EUR', 'referral', ?, timestamptz '2027-10-03 09:00:00+00',"
						+ " 'Neko Ko Je Knjizio')")
				.params(himself, referrer).update();

		List<MockHttpServletResponse> both = inThisOrder("for update",
				this::heActivatesHimself, this::heActivatesHimself);

		assertThat(both.stream().map(MockHttpServletResponse::getStatus).sorted().toList())
				.as("the second activation was answered with a fault, or both let him in")
				.containsExactly(201, 409);
		assertThat(both.get(1).getContentAsString())
				.as("the second device was told of anything but the season it holds by then")
				.contains(MyMembershipWriteApi.ALREADY_A_MEMBER);
		assertThat(db.sql("select amount from balance_entry where competitor_id = ? and reason = 'membership'")
						.param(himself).query(BigDecimal.class).list())
				.as("the fee was taken twice, or not at all").singleElement()
				.satisfies(taken -> assertThat(taken).isEqualByComparingTo("-35"));

		assertThat(db.sql("select count(*) from membership where competitor_id = ? and season = 2028")
				.param(himself).query(Long.class).single()).isOne();
	}

	/**
	 * AND HIS OWN ACTIVATION WAITS FOR AN ACT THAT HOLDS HIS ROW AND NOT HIS ACCOUNT, which is what the cancellation of a
	 * season does ({@link MemberMembershipApi}), and it may take money off his book. His account orders his activation
	 * with a booking and with his own changes; only his row orders it with this. The case is that act: it holds his row,
	 * takes the hundred euro off his book and commits while the activation waits, and the activation reads what is
	 * left. Read before the hold was over, the hundred would be spent as well.
	 */
	@Test
	void hisActivationReadsWhatAnActThatHoldsHisRowAloneLeftOnHisBook() throws Exception {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values"
						+ " (?, 100, 'EUR', 'referral', ?, timestamptz '2027-10-03 09:00:00+00',"
						+ " 'Neko Ko Je Knjizio')")
				.params(himself, referrer).update();

		ExecutorService pool = Executors.newFixedThreadPool(1);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.executeWithoutResult(held -> {
				db.sql("select 1 from competitor where id = ? for update").param(himself).query(Integer.class).single();
				db.sql("delete from balance_entry where competitor_id = ? and referred_competitor_id = ?")
						.params(himself, referrer).update();

				try {
					submitted.add(pool.submit(this::heActivatesHimself));
					untilThisManyAreStopped(1, submitted);
				} catch (InterruptedException e) {
					throw new IllegalStateException(e);
				}
			});

			MockHttpServletResponse answered = within30Seconds(submitted.getFirst(), "his activation");

			assertThat(answered.getStatus())
					.as("he was let in on money that was off his book: %s", answered.getContentAsString())
					.isEqualTo(409);
			assertThat(answered.getContentAsString()).contains(MyMembershipWriteApi.NOT_ENOUGH);
		} finally {
			pool.shutdownNow();
		}

		assertThat(db.sql("select sum(amount) from balance_entry where competitor_id = ?").param(himself)
				.query(java.math.BigDecimal.class).single()).as("his five euro stand").isEqualByComparingTo("5");
	}

	/**
	 * THE BOOKING IS STARTED AND STOPPED BEHIND THE HELD ROW, HIS CHANGE OF COUNTRY IS SENT AND STOPS BEHIND THE
	 * BOOKING, and only then is the hold let go. Answers the booking first and the change second.
	 */
	private List<MockHttpServletResponse> hisChangeOfCountryIsSentInTheMiddleOf(
			Callable<MockHttpServletResponse> booking, Runnable theRowItEndsOn) throws Exception {

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.execute(held -> {
				/* A ROW THE BOOKING ENDS ON, written and not committed. Nothing here touches his own row except the
				   key share that the foreign key takes, which stops a `for update` on it and nothing else, and
				   nothing here touches his account at all: a change of country that is stopped is stopped by the
				   booking. */
				theRowItEndsOn.run();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the reward is written and nothing has been submitted yet")
						.isZero();

				try {
					submitted.add(pool.submit(booking));
					untilThisManyAreStopped(1, submitted);

					submitted.add(pool.submit(this::movesToSerbia));
					untilThisManyAreStopped(2, submitted);
				} catch (InterruptedException e) {
					throw new IllegalStateException(e);
				}

				assertThat(submitted).as("answered although the row the booking waits for is not settled")
						.noneMatch(Future::isDone);

				held.setRollbackOnly();

				return null;
			});

			return List.of(within30Seconds(submitted.get(0), "the booking"),
					within30Seconds(submitted.get(1), "his change of country"));
		} finally {
			pool.shutdownNow();
		}
	}

	@Test
	void aSecondPressWithTheBoxClearedIsTheRepeatToo() throws Exception {
		List<MockHttpServletResponse> both = inThisOrder("for update",
				this::theScreenBooksHimWithHisBalance, () -> theScreenBooksHim(false));

		assertThat(both.get(0).getStatus()).as("the first press").isEqualTo(201);
		assertThat(both.get(1).getStatus()).as("the second press, a repeat of the first").isEqualTo(200);

		assertThat(db.sql("select count(*) from payment where competitor_id = ? and season = 2028")
				.param(himself).query(Long.class).single()).isOne();
	}

	private void assertNoCurrencyOfHisBookIsBelowNought() {
		List<String> lines = db.sql("select reason || ' ' || amount || ' ' || currency"
						+ " from balance_entry where competitor_id = ? order by id")
				.param(himself).query(String.class).list();

		for (String currency : List.of("EUR", "RSD")) {
			BigDecimal sum = db.sql("select coalesce(sum(amount), 0) from balance_entry"
							+ " where competitor_id = ? and currency = ?")
					.params(himself, currency).query(BigDecimal.class).single();

			assertThat(sum.signum())
					.as("his " + currency + " book is below nought, so the two doors did not take turns."
							+ " The lines: " + lines)
					.isGreaterThanOrEqualTo(0);
		}

		assertThat(db.sql("select coalesce(sum(amount), 0) from balance_entry"
						+ " where competitor_id = ? and currency = 'EUR'")
				.param(himself).query(BigDecimal.class).single().signum())
				.as("the euro side is restated to exactly nought when he leaves it. The lines: " + lines)
				.isZero();
	}

	/**
	 * THE HOLD, THEN THE FIRST REQUEST, THEN THE SECOND, each submitted only when the lock manager shows
	 * the one before it stopped behind this connection. {@code FreeingTwiceAtOneInstantTest}'s
	 * shape, with the wait for ONE request that file has no need of.
	 *
	 * @param lock {@code for update} or {@code for no key update}, and the class heading says which case
	 *             wants which
	 */
	private List<MockHttpServletResponse> inThisOrder(String lock,
			Callable<MockHttpServletResponse> first, Callable<MockHttpServletResponse> second)
			throws Exception {

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from competitor where id = ? " + lock)
						.param(himself).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is locked and nothing has been submitted yet")
						.isZero();

				try {
					submitted.add(pool.submit(first));
					untilThisManyAreStopped(1, submitted);

					submitted.add(pool.submit(second));
					untilThisManyAreStopped(2, submitted);
				} catch (InterruptedException e) {
					throw new IllegalStateException(e);
				}

				assertThat(submitted)
						.as("a request was answered before it reached the database")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			return List.of(within30Seconds(submitted.get(0), "the first request"),
					within30Seconds(submitted.get(1), "the second request"));
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * A REQUEST THAT DID NOT ANSWER IN THIRTY SECONDS FAILS ON A SENTENCE OF ITS OWN, and not on the clock
	 * of the case. A lock that is too weak ({@code for share}) lets two requests take the same
	 * row between them and wait on each other. {@code for no key update} is not too weak: every writer of his
	 * seasons, his payments and his book holds his row at least that hard, and what it lets through only names
	 * him (finding N1 of the review of PR 975). The only thing that ever said so was the case running out its own time, which reads as a
	 * slow machine. Every wait for an answer in this class goes through here, and says which request it was
	 * waiting for.
	 */
	private static MockHttpServletResponse within30Seconds(Future<MockHttpServletResponse> request,
			String which) throws Exception {
		try {
			return request.get(30, TimeUnit.SECONDS);
		} catch (java.util.concurrent.TimeoutException notAnswered) {
			throw new AssertionError(which + " was not answered in thirty seconds: the row it waits for"
					+ " is held by something the other request also holds, which is what a lock that is too"
					+ " weak does", notAnswered);
		}
	}

	private void untilThisManyAreStopped(int expected, List<Future<MockHttpServletResponse>> submitted)
			throws InterruptedException {

		Instant deadline = Instant.now().plusSeconds(10);

		while (BlockedBehindThisHold.count(db) < expected) {
			if (Instant.now().isAfter(deadline)) {
				throw new AssertionError(expected + " request(s) should have been stopped behind"
						+ " the held row within ten seconds. Futures: "
						+ submitted.stream().map(ThePaymentsScreenLocksTheMemberTest::whatBecameOf).toList());
			}

			Thread.sleep(20);
		}
	}

	/** What a request that was not stopped answered, because „done” alone does not say which way. */
	private static String whatBecameOf(Future<MockHttpServletResponse> request) {
		if (!request.isDone()) {
			return "still running";
		}

		try {
			MockHttpServletResponse answered = request.get();
			return answered.getStatus() + " " + answered.getContentAsString();
		} catch (Exception e) {
			return "failed: " + e;
		}
	}

	private MockHttpServletResponse movesToSerbia() throws Exception {
		long aTownInSerbia = db.sql("select geonames_id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1")
				.query(Long.class).single();

		return http.perform(put("/api/me").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, memberCookie))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"placeId\": " + aTownInSerbia + "}"))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse theScreenBooksHimWithHisBalance() throws Exception {
		return theScreenBooksHim(true);
	}

	private MockHttpServletResponse theScreenBooksHim(boolean withTheBalance) throws Exception {
		return answered(post("/api/payments").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + himself + ", \"received\": 1,"
						+ " \"useTheBalance\": " + withTheBalance + ", \"method\": \"paypal\"}"));
	}

	private MockHttpServletResponse heActivatesHimself() throws Exception {
		return answered(post("/api/me/membership").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, memberCookie))
				.contentType(MediaType.APPLICATION_JSON).content(TheFeeHeSaw.body("35", "EUR")));
	}

	private MockHttpServletResponse answered(MockHttpServletRequestBuilder request) throws Exception {
		try {
			return http.perform(request).andReturn().getResponse();
		} catch (ServletException fault) {
			MockHttpServletResponse failed = new MockHttpServletResponse();
			failed.setStatus(500);
			failed.getWriter().write(String.valueOf(NestedExceptionUtils.getMostSpecificCause(fault)));

			return failed;
		}
	}
}
