package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.statement.ASyntheticStatement;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE MAN A LINE OF A STATEMENT IS PAIRED WITH IS DELETED AT THE MOMENT A CASHIER WORKS ON THAT LINE (review of PR 943,
 * rounds 2 and 3: four deadlocks and a refused foreign key, each measured with real beans, and the person read a 500).
 *
 * <p><b>The class, and why it is closed by a shape and not by an order.</b> Every road that works on a line holds the
 * row of a member and then the row of the line ({@link PaymentApi#booked}, {@link StatementApi#confirmReliable},
 * {@link StatementApi#unbind}). Until round 3 the deletion of a man WROTE the row of the line, so every road that held
 * a line beside another row made a new cycle with it: his own confirmation, „Odveži stavku”, a booking for his partner
 * through „Ispravi”. Now the deletion only reads lines and writes down the ones paired with him in a table with no key
 * ({@link StatementApi#writeDownTheLinesPairedWith}), so it holds no row of any line.
 *
 * <p><b>How a case puts two requests in one order.</b> Committed rows and requests that really overlap, so not
 * {@code @Transactional}. A connection of the case holds the table the deletion writes down into ({@code share} mode,
 * which stops an insert and no read), so a deletion is stopped holding its man, about to read his lines; and, when the
 * other request is to come first, it holds the row of the line too, so that request is stopped holding its member.
 * Each stop is the lock manager's ({@link BlockedBehindThisHold}), so the second request is known to stand in the queue
 * before anything is let go.
 *
 * <p><b>The axes, each with both states:</b> which of the two came first, and which road meets the deletion: the group
 * „Potvrdi sve pouzdane”, the single „Potvrdi” on the Payments screen, „Odveži stavku”, a booking of his line for his
 * partner, „Odveži stavku” against a registration deleting itself ({@link MeLeavingApi}), and a statement being taken
 * that names him (review of ffe41a407, N2). What is asserted is the
 * one outcome that is consistent: no request is answered 5xx and none meets a deadlock, and the line ends either
 * worked on before he went or written down as one whose man went and refused in order.
 *
 * <p>Everything the fixture writes is taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AStatementLineIsConfirmedWhileItsMemberIsDeletedTest {

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String MODERATOR = "izvod-brisanje-moderator@primer.rs";

	private static final String HIS_NUMBER = "094301";

	private static final String HIS_EMAIL = "izvod-brisanje-clan@primer.rs";

	private static final String HER_NUMBER = "094302";

	private static final String LEAVING_EMAIL = "izvod-brisanje-prijava@primer.rs";

	private static final int STATEMENT = 9431;

	private static final int SECOND_STATEMENT = 9432;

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

	/** A member with a number, whom the line names by its reference. */
	private long him;

	/** His partner in a racing pair of 2028, to whom „Ispravi” may give his line. */
	private long her;

	/** A registration with no number, which may delete itself, and whom the second line names by the name alone. */
	private long leaving;

	private long line;

	private long secondLine;

	private String cookie;

	private String leavingCookie;

	@BeforeEach
	void aMemberHisPartnerARegistrationTwoLinesAndACashierWhoIsAlsoOverTheMembers() throws Exception {
		him = competitor(HIS_NUMBER, "Probni", "Istovremeni", "M", "00ccddeeff094301");
		her = competitor(HER_NUMBER, "Probna", "Partnerka", "F", "00ccddeeff094302");
		leaving = competitor(null, "Vukasin", "Odlazeci", "M", "00ccddeeff094303");
		db.sql("insert into racing_pair (season, man_id, woman_id) values (2028, ?, ?)").params(him, her).update();

		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Istovremeni', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " now(), now())")
				.params(HIS_EMAIL, him).update();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " created_at) values ('Vukasin', 'Odlazeci', ?, (select id from role where code = 'competitor'),"
						+ " ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv', now())")
				.params(LEAVING_EMAIL, leaving).update();
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Blagajnik', 'Brisanja', ?, (select id from role where code = 'moderator'), now())")
				.param(MODERATOR).update();

		for (String right : List.of(CompetitorApi.OVER_THE_MEMBERS)) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(MODERATOR, right).update();
		}

		cookie = ASessionOfACase.openFor(db, MODERATOR, clock.instant()).secret();
		leavingCookie = ASessionOfACase.openFor(db, LEAVING_EMAIL, clock.instant()).secret();

		byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
				.credit("PROBNI ISTOVREMENI, ULICA 1, BEOGRAD", "4200.00", "2028" + HIS_NUMBER,
						"59000000000943100 (19000000000943100-1)")
				.credit("VUKASIN ODLAZECI, ULICA 2, BEOGRAD", "4200.00", null,
						"59000000000943200 (19000000000943200-1)")
				.bytes();
		MockHttpServletResponse taken = http.perform(multipart("/api/statements")
						.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
						.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();

		assertThat(taken.getStatus()).as(taken.getContentAsString()).isEqualTo(200);

		line = lineOf("59000000000943100");
		secondLine = lineOf("59000000000943200");

		/* THE TWO LINES ARE PAIRED, each with its own man: the first reliable for him, the second waiting for a
		   person because a registration has no number. */
		assertThat(wordOf(line)).isEqualTo("reliable");
		assertThat(wordOf(secondLine)).isEqualTo("noNumber");
	}

	private long competitor(String number, String first, String last, String gender, String referral) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, ?, ?, date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, last, gender, referral).query(Long.class).single();
	}

	private long lineOf(String order) {
		return db.sql("select id from bank_statement_line where order_number like ?").param(order + "%")
				.query(Long.class).single();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		List<Long> men = List.of(him, her, leaving);
		List<Long> lines = db.sql("select l.id from bank_statement_line l join bank_statement s on s.id ="
				+ " l.statement_id where s.number in (?, ?)").params(STATEMENT, SECOND_STATEMENT).query(Long.class).list();

		for (long one : lines) {
			db.sql("update bank_statement_line set payment_id = null where id = ?").param(one).update();
			db.sql("delete from bank_statement_line_unbound where line_id = ?").param(one).update();
			db.sql("delete from bank_statement_line_man_gone where line_id = ?").param(one).update();
			db.sql("delete from balance_entry where statement_line_id = ?").param(one).update();
		}

		for (long man : men) {
			db.sql("delete from message where to_id = ?").param(man).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(man).update();
			db.sql("delete from membership_change where competitor_id = ?").param(man).update();
			db.sql("delete from membership where competitor_id = ?").param(man).update();
			db.sql("delete from payment where competitor_id = ?").param(man).update();
		}

		for (long one : lines) {
			db.sql("delete from bank_statement_line where id = ?").param(one).update();
		}

		db.sql("delete from bank_statement where number in (?, ?)").params(STATEMENT, SECOND_STATEMENT).update();
		db.sql("delete from account_session where account_id in (select id from account where email in (?, ?, ?))")
				.params(MODERATOR, HIS_EMAIL, LEAVING_EMAIL).update();
		db.sql("delete from account_admin_right where account_id in (select id from account where email = ?)")
				.param(MODERATOR).update();
		db.sql("delete from account where email in (?, ?, ?)").params(MODERATOR, HIS_EMAIL, LEAVING_EMAIL).update();

		for (long man : men) {
			db.sql("delete from competitor where id = ?").param(man).update();
		}
	}

	/** What a request came to: its status, or what it threw, with the deepest cause, so a deadlock is named. */
	private String sent(RequestBuilder request) {
		try {
			return "HTTP " + http.perform(request).andReturn().getResponse().getStatus();
		}
		catch (Exception thrown) {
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

	/** The administration deletes him, with his account. */
	private String deletingHim() {
		return sent(delete("/api/competitors/" + HIS_NUMBER + "?account=delete").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)));
	}

	/** The registration deletes itself („Obriši nalog”). */
	private String leavingHimself() {
		return sent(delete("/api/me").with(csrf()).cookie(new Cookie(SessionCookie.NAME, leavingCookie)));
	}

	/** „Potvrdi sve pouzdane" over the first line: what it came to, or what the request came to when not 200. */
	private String confirmingTheGroup() {
		try {
			MockHttpServletResponse answer = http.perform(post("/api/statements/lines/confirm-reliable").with(csrf())
							.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
							.content("{\"lines\": [" + line + "]}"))
					.andReturn().getResponse();

			if (answer.getStatus() != 200) {
				return "HTTP " + answer.getStatus();
			}

			return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get(0).get("outcome").asString();
		}
		catch (Exception thrown) {
			return named(thrown);
		}
	}

	/** „Potvrdi" on the row of the Payments screen opened from the first line, for the man it names. */
	private String confirmingTheOne() {
		return booking(him);
	}

	/** „Ispravi”: the first line, which names him, booked for his partner. */
	private String bookingForHer() {
		return booking(her);
	}

	private String booking(long whom) {
		return sent(post("/api/payments").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + whom + ", \"received\": 4200.00, \"useTheBalance\": false,"
						+ " \"method\": \"ips\", \"statementLine\": " + line + "}"));
	}

	/** „Odveži stavku”: the line unbound from the man it is paired with. */
	private String unbinding(long which, long from) {
		return sent(post("/api/statements/lines/" + which + "/unbind").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + from + "}"));
	}

	private record Came(String deleted, String other) {
	}

	/**
	 * The deletion and the other request, the first of them stopped and then the second stopped behind it, and both
	 * let go together.
	 *
	 * @param heldLine the line whose row is held too, so that a request that comes first is stopped holding its
	 *                 member; null when the deletion comes first and only the table it writes down into is held
	 */
	private Came raced(Callable<String> deletion, Callable<String> other, boolean deletionFirst, Long heldLine)
			throws Exception {
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();
		Future<String> deleted;
		Future<String> came;

		try {
			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				if (heldLine != null) {
					holding.db().sql("select id from bank_statement_line where id = ? for update").param(heldLine)
							.query(Long.class).single();
				}

				holding.db().sql("lock table bank_statement_line_man_gone in share mode").update();

				if (deletionFirst) {
					deleted = two.submit(deletion);
					submitted.add(deleted);
					holding.untilBehind(1, submitted);
					came = two.submit(other);
					submitted.add(came);
				} else {
					came = two.submit(other);
					submitted.add(came);
					holding.untilBehind(1, submitted);
					deleted = two.submit(deletion);
					submitted.add(deleted);
				}

				holding.untilBehind(2, submitted);
				holding.commit();
			}

			return new Came(deleted.get(30, TimeUnit.SECONDS), came.get(30, TimeUnit.SECONDS));
		} finally {
			two.shutdownNow();
		}
	}

	private String wordOf(long which) throws Exception {
		MockHttpServletResponse answer = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.get("/api/statements/lines")
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();

		for (var one : mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8))) {
			if (one.get("id").asLong() == which) {
				return one.get("waitsBecause").isNull() ? one.get("state").asString()
						: one.get("waitsBecause").asString();
			}
		}

		return "settled";
	}

	/** Whose payment the line is booked to, and 0 when it is booked to nobody. */
	private long bookedTo(long which) {
		return db.sql("select coalesce(p.competitor_id, 0) from bank_statement_line l left join payment p"
				+ " on p.id = l.payment_id where l.id = ?").param(which).query(Long.class).single();
	}

	private boolean writtenDownAsOneWhoseManWent(long which) {
		return db.sql("select exists(select 1 from bank_statement_line_man_gone where line_id = ?)").param(which)
				.query(Boolean.class).single();
	}

	private boolean unbound(long which) {
		return db.sql("select exists(select 1 from bank_statement_line_unbound where line_id = ?)").param(which)
				.query(Boolean.class).single();
	}

	private boolean stands(long man) {
		return db.sql("select count(*) from competitor where id = ?").param(man).query(Long.class).single() == 1;
	}

	@Test
	void theDeletionFirstAndTheGroupConfirmationBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(this::deletingHim, this::confirmingTheGroup, true, null);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "notReliable"));
		assertThat(stands(him)).isFalse();
		assertThat(bookedTo(line)).isZero();
		assertThat(writtenDownAsOneWhoseManWent(line)).isTrue();
		assertThat(wordOf(line)).isEqualTo("pairedMemberLeft");
	}

	@Test
	void theGroupConfirmationFirstBooksTheLineAndTheDeletionComesAfter() throws Exception {
		Came came = raced(this::deletingHim, this::confirmingTheGroup, false, line);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "booked"));
		assertThat(stands(him)).isFalse();
		assertThat(writtenDownAsOneWhoseManWent(line)).as("booked before he went, and a cancellation could give it back")
				.isTrue();
	}

	@Test
	void theDeletionFirstAndTheSingleConfirmationBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(this::deletingHim, this::confirmingTheOne, true, null);

		assertThat(came.deleted()).as("the deletion").isEqualTo("HTTP 204");
		assertThat(came.other()).as("the single confirmation, not a 5xx").isIn("HTTP 404", "HTTP 409", "HTTP 400");
		assertThat(stands(him)).isFalse();
		assertThat(bookedTo(line)).isZero();
		assertThat(writtenDownAsOneWhoseManWent(line)).isTrue();
	}

	@Test
	void theSingleConfirmationFirstBooksTheLineAndTheDeletionComesAfter() throws Exception {
		Came came = raced(this::deletingHim, this::confirmingTheOne, false, line);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 201"));
		assertThat(stands(him)).isFalse();
	}

	/**
	 * „ODVEŽI STAVKU” BEHIND HIS DELETION (review of PR 943, round 3, V1): it waits for his row, then finds a line that
	 * names nobody, and refuses in order; taken the line first, it passed its check while he still stood and then met
	 * the foreign key of the row it writes after he was gone.
	 */
	@Test
	void theDeletionFirstAndAnUnbindingBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(this::deletingHim, () -> unbinding(line, him), true, null);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 409"));
		assertThat(unbound(line)).isFalse();
		assertThat(writtenDownAsOneWhoseManWent(line)).isTrue();
	}

	@Test
	void anUnbindingFirstAndTheDeletionAfterItLeavesTheTraceAndTheLineWrittenDown() throws Exception {
		Came came = raced(this::deletingHim, () -> unbinding(line, him), false, line);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 204"));
		assertThat(unbound(line)).isTrue();
		assertThat(writtenDownAsOneWhoseManWent(line)).as("unbound before he went, and it named him").isTrue();
		assertThat(wordOf(line)).isEqualTo("unbound");
	}

	/**
	 * HIS LINE BOOKED FOR HIS PARTNER THROUGH „ISPRAVI” WHILE HE IS DELETED (review of PR 943, round 3, V2): the
	 * deletion tells her that their pair is broken, which takes her row after his, and the booking holds her row and
	 * then the line. While the deletion wrote the line, that was a cycle.
	 */
	@Test
	void theDeletionFirstAndABookingForHisPartnerBehindItBothGoThrough() throws Exception {
		Came came = raced(this::deletingHim, this::bookingForHer, true, line);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 201"));
		assertThat(stands(him)).isFalse();
		assertThat(bookedTo(line)).isEqualTo(her);
	}

	@Test
	void aBookingForHisPartnerFirstAndTheDeletionAfterItBothGoThrough() throws Exception {
		Came came = raced(this::deletingHim, this::bookingForHer, false, line);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 201"));
		assertThat(stands(him)).isFalse();
		assertThat(bookedTo(line)).isEqualTo(her);
	}

	/**
	 * „ODVEŽI STAVKU” AGAINST A REGISTRATION DELETING ITSELF (review of PR 943, round 2, S2): the road that held him
	 * before the deletion ever wrote a line, and still the unbinding answered 500, first on the foreign key and then on a
	 * deadlock.
	 */
	@Test
	void aRegistrationLeavingFirstAndAnUnbindingBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(this::leavingHimself, () -> unbinding(secondLine, leaving), true, null);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 409"));
		assertThat(stands(leaving)).isFalse();
		assertThat(unbound(secondLine)).isFalse();
		assertThat(writtenDownAsOneWhoseManWent(secondLine)).isTrue();
		assertThat(wordOf(secondLine)).isEqualTo("pairedMemberLeft");
	}

	@Test
	void anUnbindingFirstAndTheRegistrationLeavingAfterIt() throws Exception {
		Came came = raced(this::leavingHimself, () -> unbinding(secondLine, leaving), false, secondLine);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 204"));
		assertThat(stands(leaving)).isFalse();
		assertThat(unbound(secondLine)).isTrue();
		assertThat(writtenDownAsOneWhoseManWent(secondLine)).isTrue();
	}

	private static final String A_NEW_ORDER = "59000000000943300";

	/** A second statement with one line of his name and no reference. */
	private String takingAStatementOfHis() {
		byte[] bytes = ASyntheticStatement.number(SECOND_STATEMENT).dated("17.11.2027")
				.credit("PROBNI ISTOVREMENI, ULICA 1, BEOGRAD", "4200.00", null, A_NEW_ORDER + " (19000000000943300-1)")
				.bytes();

		return sent(multipart("/api/statements")
				.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes)).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)));
	}

	/**
	 * A STATEMENT IS TAKEN WHILE HE IS DELETED, THE TAKING FIRST (review of ffe41a407, N2): its line stands when the
	 * deletion reads the lines, so it is written down, although the deletion began before the line was committed.
	 *
	 * <p>The taking is stopped by an order number of the same value that this case has not committed, with the lock the
	 * deletion waits for already in hand, and the number is given back by a rollback.
	 */
	@Test
	void aStatementTakenFirstAndTheDeletionBehindItWritesItsLineDown() throws Exception {
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();

		try {
			Future<String> taken;
			Future<String> deleted;

			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				holding.db().sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount,"
								+ " purpose, season) select statement_id, 99, ?, 'NIKO', 1, 'Nista', 2028"
								+ " from bank_statement_line where id = ?")
						.params(A_NEW_ORDER + " (19000000000943300-1)", line).update();
				taken = two.submit(this::takingAStatementOfHis);
				submitted.add(taken);
				holding.untilBehind(1, submitted);
				deleted = two.submit(this::deletingHim);
				submitted.add(deleted);
				holding.untilBehind(2, submitted);
			}

			assertThat(taken.get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
			assertThat(deleted.get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			two.shutdownNow();
		}

		assertThat(stands(him)).isFalse();
		assertThat(writtenDownAsOneWhoseManWent(lineOf(A_NEW_ORDER))).isTrue();
		assertThat(wordOf(lineOf(A_NEW_ORDER))).isEqualTo("pairedMemberLeft");
	}

	/**
	 * AND THE ANSWER OF THE TAKING IS READ BEFORE HE CAN GO. It asks for the fee expected of him in a statement of its
	 * own, and a deletion that ended before that left it asking about nobody, a 500 over a statement that was kept. The
	 * taking is stopped at the price list, which is read by its answer and by nothing it writes, and the deletion has to
	 * stand behind it there.
	 */
	@Test
	void aDeletionWaitsForTheAnswerOfTheTakingAndNotOnlyForItsLines() throws Exception {
		ExecutorService two = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();

		try {
			Future<String> taken;
			Future<String> deleted;

			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				holding.db().sql("lock table price_row in access exclusive mode").update();
				taken = two.submit(this::takingAStatementOfHis);
				submitted.add(taken);
				holding.untilBehind(1, submitted);
				deleted = two.submit(this::deletingHim);
				submitted.add(deleted);
				holding.untilBehind(2, submitted);
			}

			assertThat(taken.get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 200");
			assertThat(deleted.get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			two.shutdownNow();
		}

		assertThat(writtenDownAsOneWhoseManWent(lineOf(A_NEW_ORDER))).isTrue();
	}

	/**
	 * AND THE DELETION FIRST: the statement waits for it to end, so none of its lines ever named him, and it is read as
	 * every statement taken after he went.
	 */
	@Test
	void theDeletionFirstAndAStatementTakenBehindItNamesHimNever() throws Exception {
		Came came = raced(this::deletingHim, this::takingAStatementOfHis, true, null);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came("HTTP 204", "HTTP 200"));
		assertThat(stands(him)).isFalse();
		assertThat(writtenDownAsOneWhoseManWent(line)).as("the line that stood when he went").isTrue();
		assertThat(writtenDownAsOneWhoseManWent(lineOf(A_NEW_ORDER))).isFalse();
		assertThat(wordOf(lineOf(A_NEW_ORDER))).isEqualTo("nobodyNamed");
	}

	/** TWO MEMBERS DELETED AT ONCE DO NOT WAIT FOR EACH OTHER over the lines: the second goes while the first stands. */
	@Test
	void oneDeletionThatHasReadTheLinesDoesNotStopAnother() throws Exception {
		ExecutorService one = Executors.newSingleThreadExecutor();

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("lock table bank_statement_line_man_gone in row exclusive mode").update();

			assertThat(one.submit(this::leavingHimself).get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 204");
		} finally {
			one.shutdownNow();
		}

		assertThat(stands(leaving)).isFalse();
	}
}
