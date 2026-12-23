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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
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
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE PRICE LIST AND MORE THAN ONE TRANSACTION: two administrators in one instant and what the history says of them, a payment being booked beside a price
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

	@MockitoSpyBean
	private PriceChanges changes;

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
		db.sql("delete from price_change").update();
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
		assertThat(history()).as("the refused one is not a change").containsExactly(
				was.eur() + "/" + was.rsd() + " -> " + stands().eur() + "/" + stands().rsd());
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

	/**
	 * TWO SAVES WITHOUT A WORD ABOUT WHAT THEY SAW, so both are written, and the history says so in two lines: the second
	 * wrote over what the first left and not over the price both of them began on.
	 */
	@Test
	void twoSavesAtOnceAreTwoLinesAndTheSecondStartsWhereTheFirstEnded() throws Exception {
		together(blindly("41", "4900"), blindly("42", "5000"));

		List<String> lines = history();

		assertThat(lines).hasSize(2);
		assertThat(lines.get(0)).startsWith(was.eur() + "/" + was.rsd() + " -> ");
		assertThat(lines.get(1)).isEqualTo(lines.get(0).split(" -> ")[1] + " -> " + stands().eur() + "/" + stands().rsd());
	}

	/** The same price saved twice at once is one change. */
	@Test
	void theSamePriceSavedTwiceAtOnceIsOneLine() throws Exception {
		together(blindly("41", "4900"), blindly("41", "4900"));

		assertThat(history()).containsExactly(was.eur() + "/" + was.rsd() + " -> 41.00/4900.00");
	}

	/** NO PRICE WITHOUT ITS LINE: where the line cannot be written, the price stays as it was. */
	@Test
	void aPriceWhoseChangeCannotBeRememberedIsNotChanged() {
		doThrow(new IllegalStateException("no line")).when(changes).remember(any(), any(), anyLong(), any(), any());

		assertThatThrownBy(() -> http.perform(asking("41", "4900", false))).rootCause().hasMessage("no line");

		assertThat(stands()).isEqualTo(was);
	}

	private void together(MockHttpServletRequestBuilder one, MockHttpServletRequestBuilder other) throws Exception {
		List<CompletableFuture<MockHttpServletResponse>> both;

		try (AHeldTransaction held = new AHeldTransaction(pool)) {
			held.db().sql("select id from price_row where key = ? for update").param(ACTED).query(Long.class).single();

			both = List.of(sent(one), sent(other));
			held.untilBehind(2, both);
			held.commit();
		}

		for (CompletableFuture<MockHttpServletResponse> answered : both) {
			assertThat(answered.get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
		}
	}

	/** Every change of the row this file writes, the oldest first. */
	private List<String> history() {
		return db.sql("select eur_before || '/' || rsd_before || ' -> ' || eur_after || '/' || rsd_after from price_change"
				+ " where price_row_id = (select id from price_row where key = ?) order by id").param(ACTED)
				.query(String.class).list();
	}

	private MockHttpServletRequestBuilder blindly(String eur, String rsd) {
		return asking(eur, rsd, false);
	}

	private MockHttpServletRequestBuilder asking(String eur, String rsd, boolean sayingWhatHeSaw) {
		return put("/api/pricing/" + ACTED).with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"label\":\"" + was.label() + "\",\"eur\":" + eur + ",\"rsd\":" + rsd + (sayingWhatHeSaw
						? ",\"seen\":{\"label\":\"" + was.label() + "\",\"eur\":" + was.eur() + ",\"rsd\":" + was.rsd() + "}" : "")
						+ "}");
	}

	private CompletableFuture<MockHttpServletResponse> saving(String eur, String rsd) {
		return sent(asking(eur, rsd, true));
	}

	private CompletableFuture<MockHttpServletResponse> sent(MockHttpServletRequestBuilder asking) {
		return CompletableFuture.supplyAsync(() -> {
			try {
				return http.perform(asking).andReturn().getResponse();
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
