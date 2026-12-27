package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.statement.ASyntheticStatement;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * A MAN A WAITING LINE NAMES IS DELETED WHILE THE LINES ARE BEING READ (review of dddf0ff0e, N1).
 *
 * <p>The lines are read and the men with them, and only then is each line asked why it waits. A man deleted in
 * between used to answer the whole request 404 or 500, and in „Potvrdi sve pouzdane" that lost the outcomes of the
 * lines already booked. The deletion is made to happen at exactly that moment: it runs, through its own route and to
 * its end, the first time the price list is asked for, which is after the men were read and before the last line has
 * been asked about.
 *
 * <p>Three lines are reliable, in this order: his, hers, and a junior's. The junior is the one deleted, and his
 * line is asked about last, after the price list was asked for; his amount is the junior's, so it is reliable only
 * while his own birth year is the one read.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AStatementIsReadAsAManItNamesIsDeletedTest {

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String MODERATOR = "izvod-citanje-moderator@primer.rs";

	private static final String HIS_NUMBER = "094311";

	private static final String HER_NUMBER = "094312";

	private static final String JUNIOR_NUMBER = "094313";

	private static final int STATEMENT = 9441;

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
	private Clock clock;

	@Autowired
	private ObjectMapper mapper;

	@MockitoSpyBean
	private PriceRows priceRows;

	private long him;

	private long her;

	private long junior;

	private long hisLine;

	private long herLine;

	private long juniorsLine;

	private String cookie;

	/** What the deletion in the middle of the reading came to, and null while it has not run. */
	private String deleted;

	@BeforeEach
	void threeMembersThreeReliableLinesAndACashier() throws Exception {
		him = competitor(HIS_NUMBER, "Probni", "Citani", "M", "00ccddeeff094311");
		her = competitor(HER_NUMBER, "Probna", "Druga", "F", "00ccddeeff094312");
		junior = competitor(JUNIOR_NUMBER, "Probni", "Brisani", "M", "00ccddeeff094313");
		db.sql("update competitor set birth_date = date '2015-05-15' where id = ?").param(junior).update();
		String juniorsAmount = MembershipPrice.on(priceRows.all(), java.time.LocalDate.of(2027, 11, 26), 2015, 2028,
				Currency.RSD).expected().setScale(2).toPlainString();
		assertThat(juniorsAmount).as("or the case says nothing about the birth year").isNotEqualTo("4200.00");
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Blagajnik', 'Citanja', ?, (select id from role where code = 'moderator'), now())")
				.param(MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(MODERATOR, CompetitorApi.OVER_THE_MEMBERS).update();
		cookie = ASessionOfACase.openFor(db, MODERATOR, clock.instant()).secret();

		byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
				.credit("PROBNI CITANI, ULICA 1, BEOGRAD", "4200.00", "2028" + HIS_NUMBER,
						"59000000000944100 (19000000000944100-1)")
				.credit("PROBNA DRUGA, ULICA 2, BEOGRAD", "4200.00", "2028" + HER_NUMBER,
						"59000000000944200 (19000000000944200-1)")
				.credit("PROBNI BRISANI, ULICA 3, BEOGRAD", juniorsAmount, "2028" + JUNIOR_NUMBER,
						"59000000000944300 (19000000000944300-1)")
				.bytes();
		MockHttpServletResponse taken = http.perform(multipart("/api/statements")
						.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
						.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();

		assertThat(taken.getStatus()).as(taken.getContentAsString()).isEqualTo(200);

		hisLine = lineOf("59000000000944100");
		herLine = lineOf("59000000000944200");
		juniorsLine = lineOf("59000000000944300");
		assertThat(wordOf(hisLine)).isEqualTo("reliable");
		assertThat(wordOf(herLine)).isEqualTo("reliable");
		assertThat(wordOf(juniorsLine)).isEqualTo("reliable");
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		Mockito.reset(priceRows);

		List<Long> lines = db.sql("select l.id from bank_statement_line l join bank_statement s on s.id ="
				+ " l.statement_id where s.number = ?").param(STATEMENT).query(Long.class).list();

		for (long one : lines) {
			db.sql("update bank_statement_line set payment_id = null where id = ?").param(one).update();
			db.sql("delete from bank_statement_line_unbound where line_id = ?").param(one).update();
			db.sql("delete from bank_statement_line_man_gone where line_id = ?").param(one).update();
			db.sql("delete from balance_entry where statement_line_id = ?").param(one).update();
		}

		for (long man : List.of(him, her, junior)) {
			db.sql("delete from message where to_id = ?").param(man).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(man).update();
			db.sql("delete from membership_change where competitor_id = ?").param(man).update();
			db.sql("delete from membership where competitor_id = ?").param(man).update();
			db.sql("delete from payment where competitor_id = ?").param(man).update();
		}

		for (long one : lines) {
			db.sql("delete from bank_statement_line where id = ?").param(one).update();
		}

		db.sql("delete from bank_statement where number = ?").param(STATEMENT).update();
		db.sql("delete from account_session where account_id in (select id from account where email = ?)")
				.param(MODERATOR).update();
		db.sql("delete from account_admin_right where account_id in (select id from account where email = ?)")
				.param(MODERATOR).update();
		db.sql("delete from account where email = ?").param(MODERATOR).update();

		for (long man : List.of(him, her, junior)) {
			db.sql("delete from competitor where id = ?").param(man).update();
		}
	}

	@Test
	void theListAnswersWithEveryLineAndTheNextReadingSaysTheManIsGone() throws Exception {
		theJuniorIsDeletedInTheMiddleOfTheReadingWhen(() -> true);

		MockHttpServletResponse answer = sent(get("/api/statements/lines"));

		assertThat(deleted).isEqualTo("HTTP 204");
		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(wordIn(answer, juniorsLine)).as("as he stood when the men were read").isEqualTo("reliable");
		assertThat(wordOf(juniorsLine)).isEqualTo("pairedMemberLeft");
	}

	@Test
	void theUnbindingIsDoneWhileAnotherManIsDeleted() throws Exception {
		theJuniorIsDeletedInTheMiddleOfTheReadingWhen(() -> true);
		/* The setup read the list, which asks about every line. */
		Mockito.clearInvocations(priceRows);

		MockHttpServletResponse answer = sent(post("/api/statements/lines/" + hisLine + "/unbind").with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content("{\"competitorId\": " + him + "}"));

		assertThat(deleted).isEqualTo("HTTP 204");
		assertThat(answer.getStatus()).isEqualTo(204);
		/* ONE LINE IS ASKED ABOUT, not every open one: the price list is read for his and for nobody else's. */
		verify(priceRows).all();
		assertThat(wordOf(hisLine)).isEqualTo("unbound");
	}

	/**
	 * THE ONE THAT LOSES MONEY'S TRAIL: the first line is booked and committed, and the man of a later one is
	 * gone while the second is being read. Every line still gets its outcome.
	 */
	@Test
	void theGroupConfirmationAnswersForEveryLineWhenTheManOfALaterOneGoes() throws Exception {
		theJuniorIsDeletedInTheMiddleOfTheReadingWhen(this::hisLineIsBooked);

		MockHttpServletResponse answer = sent(post("/api/statements/lines/confirm-reliable").with(csrf())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"lines\": [" + hisLine + ", " + herLine + ", " + juniorsLine + "]}"));

		assertThat(deleted).isEqualTo("HTTP 204");
		assertThat(answer.getStatus()).isEqualTo(200);

		var outcomes = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
		List<String> came = new ArrayList<>();
		outcomes.forEach(one -> came.add(one.get("line").asLong() + " " + one.get("outcome").asString()));

		assertThat(came).containsExactly(hisLine + " booked", herLine + " booked", juniorsLine + " notReliable");
		assertThat(hisLineIsBooked()).isTrue();
		assertThat(db.sql("select count(*) from payment where competitor_id = ?").param(junior).query(Long.class)
				.single()).isZero();
	}

	/**
	 * The junior's deletion, run once and to its end, in its own thread and so on its own connection, the first time the
	 * price list is asked for after the condition holds. The condition is asked on that thread too, so it sees
	 * only what is committed.
	 */
	private void theJuniorIsDeletedInTheMiddleOfTheReadingWhen(BooleanSupplier condition) {
		doAnswer(call -> {
			if (deleted == null) {
				CompletableFuture.runAsync(() -> {
					if (condition.getAsBoolean()) {
						deleted = "started";
						deleted = deletingTheJunior();
					}
				}).get(30, TimeUnit.SECONDS);
			}

			return call.callRealMethod();
		}).when(priceRows).all();
	}

	private String deletingTheJunior() {
		try {
			return "HTTP " + sent(delete("/api/competitors/" + JUNIOR_NUMBER + "?account=delete").with(csrf()))
					.getStatus();
		}
		catch (Exception thrown) {
			return "THROWN " + thrown.getMessage();
		}
	}

	private MockHttpServletResponse sent(AbstractMockHttpServletRequestBuilder<?> request)
			throws Exception {
		return http.perform(request.cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse();
	}

	private boolean hisLineIsBooked() {
		return db.sql("select payment_id is not null from bank_statement_line where id = ?").param(hisLine)
				.query(Boolean.class).single();
	}

	private String wordOf(long which) throws Exception {
		return wordIn(sent(get("/api/statements/lines")), which);
	}

	private String wordIn(MockHttpServletResponse answer, long which) throws Exception {
		for (var one : mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8))) {
			if (one.get("id").asLong() == which) {
				return one.get("waitsBecause").isNull() ? one.get("state").asString()
						: one.get("waitsBecause").asString();
			}
		}

		return "settled";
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
}
