package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE PRICE LIST AND MORE THAN ONE TRANSACTION: two administrators in one instant, a payment being booked beside a price
 * being changed, and one snapshot for a whole count. Real commits, so it takes its rows away itself.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class APriceSavedTwiceAtOneInstantTest {

	private static final String MAY = "dvaput-cenovnik@primer.rs";

	private static final String ACTED = "regular";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@MockitoSpyBean
	private PriceRows priceRows;

	private String cookie;

	private PricingWriteApi.Written was;

	@BeforeEach
	void onePriceListAndOneWhoMayChangeIt() {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = 'moderator'))").param(MAY).update();
		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?),"
				+ " 'entity:pricing')").param(MAY).update();
		cookie = ASessionOfACase.openForAnyDay(db, MAY).secret();
		was = stands();
	}

	@AfterEach
	void thePriceListIsAsItWas() {
		db.sql("update price_row set label = ?, eur = ?, rsd = ? where key = ?")
				.params(was.label(), was.eur(), was.rsd(), ACTED).update();
		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)").param(MAY)
				.update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(MAY).update();
		db.sql("delete from account where email = ?").param(MAY).update();
	}

	/**
	 * BOTH BEGAN ON THE SAME PRICE AND BOTH ARE AT THE ROW TOGETHER: one is written, the other is told what now stands,
	 * and what now stands is what the first one wrote.
	 */
	@Test
	void ofTwoSavesFromOnePriceTheSecondIsToldWhatTheFirstWrote() throws Exception {
		List<CompletableFuture<MockHttpServletResponse>> both;

		try (AHeldTransaction held = new AHeldTransaction(pool)) {
			held.db().sql("select id from price_row where key = ? for update").param(ACTED).query(Long.class).single();

			both = List.of(saving("41", "4900"), saving("42", "5000"));
			held.untilBehind(2, both);
			held.commit();
		}

		List<MockHttpServletResponse> answers = List.of(both.get(0).get(30, TimeUnit.SECONDS),
				both.get(1).get(30, TimeUnit.SECONDS));

		assertThat(answers).extracting(MockHttpServletResponse::getStatus).containsExactlyInAnyOrder(200, 409);

		JsonNode refused = read(answers.stream().filter(one -> one.getStatus() == 409).findFirst().orElseThrow());
		JsonNode written = read(answers.stream().filter(one -> one.getStatus() == 200).findFirst().orElseThrow());

		assertThat(refused.path("reason").asString()).isEqualTo("thePriceListHasMoved");
		assertThat(refused.path("now")).isEqualTo(written);
		assertThat(stands().eur()).isEqualByComparingTo(written.path("eur").decimalValue());
	}

	/** Booking a payment holds the row's KEY and nothing more, and a price is changed beside it without waiting. */
	@Test
	void aPriceIsChangedWhileAPaymentOnTheRowIsBeingBooked() throws Exception {
		try (AHeldTransaction booking = new AHeldTransaction(pool)) {
			/* What `payment_price_row_fk` takes on this row for an insert that names it. */
			booking.db().sql("select id from price_row where key = ? for key share").param(ACTED).query(Long.class).single();

			assertThat(saving("41", "4900").get(15, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
		}

		assertThat(stands().eur()).isEqualByComparingTo(new BigDecimal("41"));
	}

	/** ONE SNAPSHOT AND NO WRITING, asked of the database while the count is being made. */
	@Test
	void theCountIsOneReadingOfTheDatabaseAndMayNotWriteToIt() throws Exception {
		List<String> under = new CopyOnWriteArrayList<>();

		doAnswer(reading -> {
			under.add(db.sql("select current_setting('transaction_isolation') || ', read only '"
					+ " || current_setting('transaction_read_only')").query(String.class).single());
			return reading.callRealMethod();
		}).when(priceRows).all();

		assertThat(http.perform(get("/api/pricing/standing").cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse().getStatus()).isEqualTo(200);
		assertThat(under).isNotEmpty().containsOnly("repeatable read, read only on");
	}

	private CompletableFuture<MockHttpServletResponse> saving(String eur, String rsd) {
		return CompletableFuture.supplyAsync(() -> {
			try {
				return http.perform(put("/api/pricing/" + ACTED).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
						.content("{\"label\":\"" + was.label() + "\",\"eur\":" + eur + ",\"rsd\":" + rsd
								+ ",\"seen\":{\"label\":\"" + was.label() + "\",\"eur\":" + was.eur() + ",\"rsd\":"
								+ was.rsd() + "}}")).andReturn().getResponse();
			} catch (Exception broken) {
				throw new IllegalStateException(broken);
			}
		});
	}

	private PricingWriteApi.Written stands() {
		return db.sql("select key, label, eur, rsd from price_row where key = ?").param(ACTED)
				.query((row, i) -> new PricingWriteApi.Written(row.getString(1), row.getString(2), row.getBigDecimal(3),
						row.getBigDecimal(4))).single();
	}

	private static JsonNode read(MockHttpServletResponse answered) throws Exception {
		return new ObjectMapper().readTree(answered.getContentAsString(StandardCharsets.UTF_8));
	}
}
