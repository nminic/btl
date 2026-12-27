package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE BLOCK „SEZONA” OF THE PANEL ({@link PanelSeasonApi}): who may read it, and every number of it in both of its
 * states.
 *
 * <p><b>The day is 27.12.2027</b>, so the season on sale (2028) is not the season being run (2027): a member of 2027
 * alone is one who has not paid, and his payment is of no month of this table.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class PanelSeasonApiTest {

	private static final Instant TODAY = Instant.parse("2027-12-27T10:00:00Z");

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	private static final String EVERY_TICK = "moderator-sve@primer.rs";

	private static final String A_COMPETITOR = "takmicar@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	@BeforeEach
	void aSeasonOnSale() {
		clock.moveTo(TODAY);

		staff(THE_SUPERADMIN, "superadmin");
		staff(EVERY_TICK, "moderator");
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " select (select id from account where email = ?), code from admin_right").param(EVERY_TICK).update();
		staff(A_COMPETITOR, "competitor");
	}

	@Test
	void aVisitorIsAskedToSignInAndEverybodyButTheAdministratorIsToldThereIsNothingHere() throws Exception {
		assertThat(http.perform(get("/api/panel/season")).andReturn().getResponse().getStatus()).isEqualTo(401);

		for (String refused : List.of(EVERY_TICK, A_COMPETITOR)) {
			var response = http.perform(get("/api/panel/season")
					.cookie(new Cookie(SessionCookie.NAME, sessions.get(refused).secret()))).andReturn().getResponse();

			assertThat(response.getStatus()).as(refused).isEqualTo(404);
			assertThat(response.getContentAsString()).as(refused).doesNotContain("season\"");
		}
	}

	@Test
	void everyBasisOfTheSeasonOnSaleIsCountedApartAndAnotherSeasonIsNot() throws Exception {
		/* THREE, TWO AND ONE, so no two of the three numbers can stand in for each other. */
		for (String number : List.of("000011", "000012", "000013")) {
			holds(competitor(number), 2028, "2027-12-01T10:00:00Z", "30.00", "EUR");
		}
		for (String number : List.of("000021", "000022")) {
			HeldOn.season(db, competitor(number), 2028, "feeExempt");
		}
		long onABalance = competitor("000031");
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, 30.00, 'EUR', 'overpayment', 2027,"
						+ " timestamptz '2026-10-19 10:00:00+00', 'Blagajnik Probni')").param(onABalance).update();
		HeldOn.season(db, onABalance, 2028, "balance");

		/* FOUR WHO DO NOT HOLD IT: two members of the season being run on two bases, one with a number and no season, one
		   registration. */
		holds(competitor("000041"), 2027, "2027-12-02T10:00:00Z", "30.00", "EUR");
		HeldOn.season(db, competitor("000042"), 2027, "feeExempt");
		competitor("000043");
		account("nov@primer.rs", competitor(null), "2027-12-20 10:00:00+00");

		/* AND THE HISTORY OF RACES, on no list: with neither a number nor an account. It holds a season here, which no road
		   of the portal gives it, so that both of the counts are asked whom they count. */
		HeldOn.season(db, competitor(null), 2028, "feeExempt");

		JsonNode season = season();

		assertThat(season.path("season").asInt()).isEqualTo(2028);
		assertThat(season.path("competitors").asInt()).isEqualTo(10);
		assertThat(season.path("payment").asInt()).isEqualTo(3);
		assertThat(season.path("feeExempt").asInt()).isEqualTo(2);
		assertThat(season.path("balance").asInt()).isEqualTo(1);

		/* THE SAME COMPETITORS THE LIST OF THEM HOLDS, on the same database. */
		assertThat(StreamSupport.stream(asked("/api/roster").path("competitors").spliterator(), false).count())
				.isEqualTo(10);
	}

	@Test
	void theMonthsRunFromTheOneTheSeasonWentOnSaleInTheNewestFirstAndEverythingBeforeIsOneRow() throws Exception {
		JsonNode periods = season().path("periods");

		assertThat(days(periods)).containsExactly("2027-12-01 2027-12-31", "2027-11-01 2027-11-30", "null 2027-10-31");
		/* AND A MONTH IN WHICH NOTHING HAPPENED IS A ROW OF NOUGHTS, with a sum for every currency there is. */
		assertThat(periods.get(1).path("newcomers").asInt(-1)).isZero();
		assertThat(periods.get(1).path("payments").asInt(-1)).isZero();
		assertThat(money(periods.get(1))).isEqualTo("EUR 0 RSD 0");
	}

	@Test
	void theFirstMonthIsTheOneTheClockOpensTheSaleIn() {
		LocalDate opens = LocalDate.of(2027, 1, 1);

		while (SeasonClock.seasonBeingPaidFor(opens.atStartOfDay(SeasonClock.ZONE)) == 2027) {
			opens = opens.plusDays(1);
		}

		assertThat(opens.getMonth()).isEqualTo(PanelSeasonApi.A_SEASON_GOES_ON_SALE_IN);
	}

	@Test
	void aNewcomerIsInTheMonthOfHisDayInTheLeaguesZoneAndOneWithNoDayIsInTheRowOfEverythingBefore() throws Exception {
		/* THE LAST HALF HOUR OF NOVEMBER IN UTC IS DECEMBER IN BELGRADE, and one minute less is November there too. */
		account("decembar@primer.rs", competitor(null), "2027-11-30 23:30:00+00");
		account("decembar2@primer.rs", competitor(null), "2027-12-15 10:00:00+00");
		account("decembar3@primer.rs", competitor("000050"), "2027-12-27 09:00:00+00");
		account("novembar@primer.rs", competitor(null), "2027-11-30 22:59:00+00");
		account("novembar2@primer.rs", competitor(null), "2027-10-31 23:00:00+00");
		/* BEFORE: the last minute of October, an account older than the day the portal kept, and two numbers without an
		   account. */
		account("oktobar@primer.rs", competitor(null), "2027-10-31 22:59:00+00");
		account("stariji@primer.rs", competitor("000051"), null);
		competitor("000052");
		competitor("000053");
		/* And the history of races, which is nobody new. */
		competitor(null);

		JsonNode season = season();

		assertThat(newcomers(season)).containsExactly(3, 2, 4);
		/* EVERYBODY IS IN ONE ROW AND ONE ONLY. */
		assertThat(newcomers(season).stream().mapToInt(Integer::intValue).sum())
				.isEqualTo(season.path("competitors").asInt());
		/* THE LAST THIRTY DAYS BEGIN ON 28 NOVEMBER, so the last minutes of that month are in them. */
		assertThat(season.path("recent").path("from").asString()).isEqualTo("2027-11-28");
		assertThat(season.path("recent").path("newcomers").asInt()).isEqualTo(4);
	}

	@Test
	void theFirstOfTheThirtyDaysIsCountedAndTheDayBeforeItIsNot() throws Exception {
		account("prvi@primer.rs", competitor("000061"), "2027-11-27 23:00:00+00");
		account("pre@primer.rs", competitor("000062"), "2027-11-27 22:59:00+00");
		account("pre2@primer.rs", competitor("000063"), "2027-11-20 10:00:00+00");
		holds(competitor("000064"), 2028, "2027-11-27T23:00:00Z", "30.00", "EUR");
		holds(competitor("000065"), 2028, "2027-11-28T10:00:00Z", "30.00", "EUR");
		holds(competitor("000066"), 2028, "2027-11-27T22:59:00Z", "30.00", "EUR");

		JsonNode recent = season().path("recent");

		assertThat(recent.path("newcomers").asInt()).isEqualTo(1);
		assertThat(recent.path("payments").asInt()).isEqualTo(2);
	}

	@Test
	void theMoneyIsTheFeeOfTheRecordedPaymentsOfTheSeasonOnSaleApartByCurrency() throws Exception {
		/* DECEMBER, two in dinars and one in euros, and a fee of 3 beside the euros and another sum as what arrived: only the
		   fee for the membership is counted. */
		holds(competitor("000071"), 2028, "2027-12-05T10:00:00Z", "35.00", "EUR");
		holds(competitor("000072"), 2028, "2027-12-06T10:00:00Z", "4200.00", "RSD");
		holds(competitor("000073"), 2028, "2027-12-07T10:00:00Z", "4800.00", "RSD");
		/* NOVEMBER, by the zone of the league: 23:30 of 30 November UTC is December. */
		holds(competitor("000074"), 2028, "2027-11-30T22:30:00Z", "4100.00", "RSD");
		holds(competitor("000075"), 2028, "2027-11-30T23:30:00Z", "40.00", "EUR");
		/* BEFORE NOVEMBER. */
		holds(competitor("000076"), 2028, "2027-10-10T10:00:00Z", "25.00", "EUR");

		/* NOT COUNTED: a payment of another season, one that waits and one that was cancelled, each in December. */
		holds(competitor("000077"), 2027, "2027-12-08T10:00:00Z", "1000.00", "RSD");
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, method, state)"
						+ " values (?, 2028, (select id from price_row order by sort_order limit 1), 500.00, 'RSD', 'ips',"
						+ " 'awaited')").param(competitor("000078")).update();
		cancelled(competitor("000079"), 2028, "2027-12-09T10:00:00Z", "700.00");

		/* THE MONEY OF A DELETED MEMBER STAYS (V79), and he is on the list no longer. */
		long deleted = competitor("000080");
		holds(deleted, 2028, "2027-12-10T10:00:00Z", "4000.00", "RSD");
		db.sql("delete from competitor where id = ?").param(deleted).update();

		JsonNode season = season();
		JsonNode periods = season.path("periods");

		assertThat(StreamSupport.stream(periods.spliterator(), false).map(PanelSeasonApiTest::money).toList())
				.containsExactly("EUR 75 RSD 13000", "EUR 0 RSD 4100", "EUR 25 RSD 0");
		assertThat(StreamSupport.stream(periods.spliterator(), false).map(one -> one.path("payments").asInt()).toList())
				.containsExactly(5, 1, 1);
		assertThat(season.path("recent").path("payments").asInt()).isEqualTo(6);
		assertThat(season.path("payment").asInt()).isEqualTo(6);
	}

	@Test
	void theFirstSaleOfAllIsInTheRowBeforeNovember() throws Exception {
		clock.moveTo(Instant.parse("2026-12-27T10:00:00Z"));
		sessions.put(THE_SUPERADMIN, ASessionOfACase.openFor(db, THE_SUPERADMIN, clock.instant()));
		holds(competitor("000091"), 2027, "2026-10-20T10:00:00Z", "4200.00", "RSD");

		JsonNode season = season();

		assertThat(season.path("season").asInt()).isEqualTo(2027);
		assertThat(days(season.path("periods")))
				.containsExactly("2026-12-01 2026-12-31", "2026-11-01 2026-11-30", "null 2026-10-31");
		assertThat(money(season.path("periods").get(2))).isEqualTo("EUR 0 RSD 4200");
	}

	@Test
	void everyFieldTheScreenReadsIsAnswered() throws Exception {
		JsonNode season = season();
		JsonNode served = new ObjectMapper().readTree(Files.readString(
				Path.of("..", "frontend", "src", "test", "mock", "panel", "season.json"), StandardCharsets.UTF_8));

		assertThat(Answers.fieldsOf(season)).isEqualTo(Answers.fieldsOf(served));
		assertThat(Answers.fieldsOf(season.path("recent"))).isEqualTo(Answers.fieldsOf(served.path("recent")));
		assertThat(served.path("periods")).hasSize(3);

		for (int row = 0; row < 3; row++) {
			JsonNode his = season.path("periods").get(row);

			assertThat(Answers.fieldsOf(his)).isEqualTo(Answers.fieldsOf(served.path("periods").get(row)));
			assertThat(Answers.fieldsOf(his.path("money")))
					.isEqualTo(Answers.fieldsOf(served.path("periods").get(row).path("money")));
		}
	}

	private static List<Integer> newcomers(JsonNode season) {
		return StreamSupport.stream(season.path("periods").spliterator(), false)
				.map(one -> one.path("newcomers").asInt()).toList();
	}

	private static List<String> days(JsonNode periods) {
		return StreamSupport.stream(periods.spliterator(), false)
				.map(one -> (one.has("from") ? one.path("from").asString() : "null") + " " + one.path("to").asString())
				.toList();
	}

	private static String money(JsonNode period) {
		return "EUR " + period.path("money").path("EUR").decimalValue().stripTrailingZeros().toPlainString() + " RSD "
				+ period.path("money").path("RSD").decimalValue().stripTrailingZeros().toPlainString();
	}

	/** A season on a payment of this amount, recorded at this moment. */
	private void holds(long competitor, int season, String at, String amount, String currency) {
		Long payment = HeldOn.season(db, competitor, season, "payment", Instant.parse(at));

		db.sql("update payment set amount = ?::numeric, currency = ?, fee = case when ? = 'EUR' then 3.00 else 0 end"
				+ " where id = ?").params(amount, currency, currency, payment).update();
	}

	/** A payment recorded and then cancelled, so no season stands on it. */
	private void cancelled(long competitor, int season, String at, String amount) {
		holds(competitor, season, at, amount, "RSD");
		db.sql("delete from membership where competitor_id = ?").param(competitor).update();
		long change = db.sql("insert into membership_change (competitor_id, season, action, basis_before, reason, decided_by_name,"
						+ " decided_at) values (?, ?, 'cancelled', 'payment', 'withdrawal', 'Blagajnik Probni',"
						+ " timestamptz '2027-12-20 10:00:00+00')"
						+ " returning id").params(competitor, season).query(Long.class).single();
		db.sql("update payment set state = 'cancelled', cancelled_by_change = ? where competitor_id = ?")
				.params(change, competitor).update();
	}

	private long competitor(String number) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, 'Ime', 'Prezime', 'M', date '1990-05-05', (select id from place where rank = 1), 2027,"
						+ " substr(md5(random()::text), 1, 16), '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(number).query(Long.class).single();
	}

	private void account(String email, long competitor, String created) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, created_at)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = 'competitor'), ?, ?::timestamptz)")
				.params(email, competitor, created).update();
	}

	private void staff(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?))")
				.params(email, role).update();
		sessions.put(email, ASessionOfACase.openFor(db, email, clock.instant()));
	}

	private JsonNode season() throws Exception {
		return asked("/api/panel/season");
	}

	private JsonNode asked(String address) throws Exception {
		var response = http.perform(get(address)
				.cookie(new Cookie(SessionCookie.NAME, sessions.get(THE_SUPERADMIN).secret()))).andReturn().getResponse();

		assertThat(response.getStatus()).isEqualTo(200);

		return new ObjectMapper().readTree(response.getContentAsString(StandardCharsets.UTF_8));
	}

	static final class AClockTheCaseMoves extends Clock {

		private Instant now = TODAY;

		void moveTo(Instant when) {
			this.now = when;
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		AClockTheCaseMoves theClockOfThePanel() {
			return new AClockTheCaseMoves();
		}
	}
}
