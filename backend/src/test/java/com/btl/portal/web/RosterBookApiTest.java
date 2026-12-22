package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE WINDOWS „PREPORUKE” AND „ISTORIJA BALANSA” OF THE SCREEN „TAKMIČARI” (phase 5b), the number of referrals beside
 * the row, and whether a season held on a payment was accepted short.
 *
 * <p>The arrangement is built so that every wrong way of answering gives a different answer: a referrer who brought in
 * members, a registration that only came by the link, a member whose only season was cancelled (no row), and a reward
 * whose member was deleted; a third man with a book of his own; a member who moved country, so his book holds two
 * monies; and five seasons held on a payment, full, short, topped up by the balance, topped up in another money, and
 * topped up and then given back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class RosterBookApiTest {

	private static final String THE_SUPERADMIN = "superadmin-knjiga@primer.rs";

	private static final String OVER_THE_PAYMENTS = "moderator-uplate-knjiga@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi-knjiga@primer.rs";

	private static final String OVER_THE_PROFILES = "moderator-profili-knjiga@primer.rs";

	private static final String A_COMPETITOR = "takmicar-knjiga@primer.rs";

	private static final String PETAR = "petar-knjiga@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private final Map<String, Long> ids = new HashMap<>();

	@BeforeEach
	void aBookOfEveryShape() {
		/* PETAR BROUGHT IN FIVE: three who held a season (Luka on a payment, Teodora exempt in 2028, Mira exempt with no
		   reward written), Nikola who only came by the link and never paid, and Ognjen whose only season was cancelled,
		   which leaves no row of membership. A sixth was rewarded and has since been deleted. */
		long petar = competitor("000027", "Petar", "Lazic", "RS");
		ids.put("petar", petar);
		account(PETAR, petar);

		long luka = brought(competitor("000045", "Luka", "Maric", "RS"), petar);
		ids.put("luka", luka);
		payment(luka, 2027, "EUR", "30.00", "3.00", "33.00");

		long teodora = brought(competitor("000058", "Teodora", "Simic", "RS"), petar);
		ids.put("teodora", teodora);
		HeldOn.season(db, teodora, 2028, "feeExempt");

		long mira = brought(competitor("000061", "Mira", "Bez Nagrade", "RS"), petar);
		HeldOn.season(db, mira, 2027, "feeExempt");

		long nikola = brought(competitor(null, "Nikola", "Samo Link", "RS"), petar);
		account("nikola-knjiga@primer.rs", nikola);
		brought(competitor("000060", "Ognjen", "Ponisten", "RS"), petar);

		line(petar, "600.00", "RSD", "referral", null, luka, "2026-11-12 10:00:00+00", "Milena Savic");
		long deleted = brought(competitor("000062", "Obrisan", "Clan", "RS"), petar);
		HeldOn.season(db, deleted, 2027, "feeExempt");
		line(petar, "600.00", "RSD", "referral", null, deleted, "2026-11-20 10:00:00+00", "Milena Savic");
		line(petar, "600.00", "RSD", "referral", null, teodora, "2026-12-03 10:00:00+00", "Milena Savic");
		line(petar, "1200.00", "RSD", "overpayment", 2027, null, "2026-12-12 10:00:00+00", "Milena Savic");
		line(petar, "-1200.00", "RSD", "reversal", 2027, null, "2026-12-14 10:00:00+00", "Kasa Uplatic");

		/* THE MEMBER IS DELETED AND HIS REWARD STAYS, naming nobody (V79, `balance_entry_referred_fk` ON DELETE SET
		   NULL). */
		db.sql("delete from membership where competitor_id = ?").param(deleted).update();
		db.sql("delete from competitor where id = ?").param(deleted).update();

		/* ANA MOVED TO CROATIA: a reward and a surplus in dinars, then the whole of them out of dinars and into euros. */
		long ana = competitor("000030", "Ana", "Kovac", "HR");
		ids.put("ana", ana);
		long marko = brought(competitor("000033", "Marko", "Babic", "RS"), ana);
		HeldOn.season(db, marko, 2027, "feeExempt");
		line(ana, "600.00", "RSD", "referral", null, marko, "2026-11-14 10:00:00+00", "Milena Savic");
		line(ana, "930.00", "RSD", "overpayment", 2027, null, "2026-11-20 10:00:00+00", "Milena Savic");
		line(ana, "-1530.00", "RSD", "conversion", null, null, "2026-12-01 10:00:00+00", "Ana Kovac");
		line(ana, "12.75", "EUR", "conversion", null, null, "2026-12-01 10:00:00+00", "Ana Kovac");

		/* A THIRD MAN WITH A BOOK OF HIS OWN, IN BOTH MONIES: a few euros the schema lets stand beside his dinars, so a
		   balance after summed across the two monies says 505 where his dinars say 500 (no line of Ana's can tell the two
		   apart, since a change of country takes the whole of the old money out). And Stevan, who earned and spent, so his balance is nought and has a
		   history. */
		long treci = competitor("000099", "Treci", "Covek", "RS");
		ids.put("treci", treci);
		line(treci, "5.00", "EUR", "overpayment", 2028, null, "2026-10-30 10:00:00+00", "Neko Treci");
		line(treci, "500.00", "RSD", "overpayment", 2027, null, "2026-11-01 10:00:00+00", "Neko Treci");
		long stevan = competitor("000003", "Stevan", "Ilic", "RS");
		ids.put("stevan", stevan);
		line(stevan, "600.00", "RSD", "overpayment", 2028, null, "2026-11-01 10:00:00+00", "Milena Savic");
		line(stevan, "-600.00", "RSD", "membership", 2027, null, "2026-11-02 10:00:00+00", "Milena Savic");

		/* SARA HAS NO NUMBER AND BROUGHT IN VUK: the windows are hers as much as a member's. */
		long sara = competitor(null, "Sara", "Nikolic", "RS");
		ids.put("sara", sara);
		account("sara-knjiga@primer.rs", sara);
		long vuk = brought(competitor("000070", "Vuk", "Vukovic", "RS"), sara);
		HeldOn.season(db, vuk, 2027, "feeExempt");
		line(sara, "600.00", "RSD", "referral", null, vuk, "2026-11-30 10:00:00+00", "Milena Savic");

		/* THE HISTORY OF RACES: neither a number nor an account, so not a row of the screen. */
		ids.put("history", competitor(null, "Istorija", "Trka", "RS"));

		/* FIVE SEASONS HELD ON A PAYMENT OF 4.800 RSD (A DINAR PAYMENT CARRIES NO FEE, `payment_only_euro_carries_a_fee`). */
		long rada = competitor("000080", "Rada", "Umanjena", "RS");
		ids.put("short", rada);
		payment(rada, 2027, "RSD", "4800.00", "0.00", "4200.00");

		long dopuna = competitor("000081", "Dusan", "Dopunjen", "RS");
		ids.put("toppedUp", dopuna);
		payment(dopuna, 2027, "RSD", "4800.00", "0.00", "4200.00");
		line(dopuna, "600.00", "RSD", "overpayment", 2028, null, "2026-11-01 10:00:00+00", "Milena Savic");
		line(dopuna, "-600.00", "RSD", "membership", 2027, null, "2026-11-02 10:00:00+00", "Milena Savic");

		/* TOPPED UP IN EUROS, and then he moved: 6,67 EUR is 800,40 RSD at 120, so the season is whole; read as 6,67 of
		   anything it would be short. */
		long valuta = competitor("000082", "Vesna", "Valuta", "RS");
		ids.put("otherMoney", valuta);
		payment(valuta, 2027, "RSD", "4800.00", "0.00", "4000.00");
		line(valuta, "10.00", "EUR", "overpayment", 2028, null, "2026-11-01 10:00:00+00", "Milena Savic");
		line(valuta, "-6.67", "EUR", "membership", 2027, null, "2026-11-02 10:00:00+00", "Milena Savic");
		line(valuta, "-3.33", "EUR", "conversion", null, null, "2026-11-03 10:00:00+00", "Vesna Valuta");
		line(valuta, "399.60", "RSD", "conversion", null, null, "2026-11-03 10:00:00+00", "Vesna Valuta");

		/* TOPPED UP, THEN THE SEASON CANCELLED AND WHAT IT TOOK GIVEN BACK, and held again on the same payment: what
		   the balance pays for the season now is nothing. */
		long vraceno = competitor("000083", "Vera", "Vracena", "RS");
		ids.put("givenBack", vraceno);
		payment(vraceno, 2027, "RSD", "4800.00", "0.00", "4200.00");
		line(vraceno, "600.00", "RSD", "overpayment", 2028, null, "2026-11-01 10:00:00+00", "Milena Savic");
		line(vraceno, "-600.00", "RSD", "membership", 2027, null, "2026-11-02 10:00:00+00", "Milena Savic");
		line(vraceno, "600.00", "RSD", "reversal", 2027, null, "2026-11-03 10:00:00+00", "Milena Savic");

		staff(THE_SUPERADMIN, "superadmin", null);
		staff(OVER_THE_PAYMENTS, "moderator", "queue:payments");
		staff(OVER_THE_MEMBERS, "moderator", "entity:members");
		staff(OVER_THE_PROFILES, "moderator", "queue:profiles");
		staff(A_COMPETITOR, "competitor", null);
		sessions.put(PETAR, ASessionOfACase.openForAnyDay(db, PETAR));
	}

	@Test
	void aVisitorIsAskedToSignInAndWhoeverHasNeitherTheMembersNorThePaymentsIsToldThereIsNothingHere() throws Exception {
		for (String route : List.of("referrals", "balance")) {
			String at = "/api/roster/" + ids.get("petar") + "/" + route;

			assertThat(http.perform(get(at)).andReturn().getResponse().getStatus()).as(route).isEqualTo(401);

			for (String refused : List.of(A_COMPETITOR, OVER_THE_PROFILES)) {
				assertThat(ask(refused, at).getStatus()).as(refused + " " + route).isEqualTo(404);
			}

			for (String allowed : List.of(THE_SUPERADMIN, OVER_THE_PAYMENTS, OVER_THE_MEMBERS)) {
				assertThat(ask(allowed, at).getStatus()).as(allowed + " " + route).isEqualTo(200);
			}

			/* A KEY THAT IS NOT A ROW OF THE SCREEN is an address that is not there: the history of races, and nobody. */
			assertThat(ask(THE_SUPERADMIN, "/api/roster/" + ids.get("history") + "/" + route).getStatus())
					.as("the history of races " + route).isEqualTo(404);
			assertThat(ask(THE_SUPERADMIN, "/api/roster/" + (ids.get("history") + 100_000) + "/" + route).getStatus())
					.as("nobody " + route).isEqualTo(404);
		}
	}

	/**
	 * ONE NUMBER IN THREE PLACES (owner, 21.12.2026, P1): the column of the administration, the member's own answer and
	 * the window that names them all count those who ever held a membership. Nikola, who only came by the link, and
	 * Ognjen, whose only season was cancelled, are counted nowhere; were any of the three to count by the link, it
	 * would say five.
	 */
	@Test
	void theRowTheMemberAndTheWindowCountTheSameMembersHeBroughtIn() throws Exception {
		JsonNode window = read(THE_SUPERADMIN, "/api/roster/" + ids.get("petar") + "/referrals");

		assertThat(namesIn(window.path("brought"))).containsExactly("Luka Maric", "Teodora Simic", "Mira Bez Nagrade");
		assertThat(rowOf(ids.get("petar")).path("referrals").asInt()).isEqualTo(3);
		assertThat(read(PETAR, "/api/me").path("member").path("referredCount").asInt()).isEqualTo(3);
	}

	@Test
	void theWindowOfReferralsCarriesTheSeasonsHeldTheRewardFromTheBookAndTheRewardsOfTheDeleted() throws Exception {
		JsonNode window = read(THE_SUPERADMIN, "/api/roster/" + ids.get("petar") + "/referrals");
		JsonNode brought = window.path("brought");

		assertThat(brought.get(0).path("memberNumber").asString()).isEqualTo("000045");
		assertThat(brought.get(0).path("competitorId").asLong()).isEqualTo(ids.get("luka"));
		assertThat(brought.get(0).path("seasons").toString()).isEqualTo("[2027]");
		assertThat(brought.get(0).path("reward").decimalValue()).isEqualByComparingTo("600.00");
		assertThat(brought.get(0).path("rewardCurrency").asString()).isEqualTo("RSD");
		assertThat(brought.get(1).path("seasons").toString()).as("Teodora holds 2028 and not 2027").isEqualTo("[2028]");
		assertThat(brought.get(2).has("reward")).as("no line of a reward names Mira").isFalse();
		assertThat(brought.get(2).has("rewardCurrency")).isFalse();
		assertThat(window.path("rewardsOfTheDeleted").asInt()).isEqualTo(1);
		assertThat(window.path("balance").path("amount").decimalValue()).isEqualByComparingTo("1800.00");
		assertThat(window.path("balance").path("currency").asString()).isEqualTo("RSD");

		/* SARA, WITH NO NUMBER, HAS HER OWN; and the third man, who brought nobody, has nobody. */
		JsonNode hers = read(THE_SUPERADMIN, "/api/roster/" + ids.get("sara") + "/referrals");

		assertThat(namesIn(hers.path("brought"))).containsExactly("Vuk Vukovic");
		assertThat(hers.path("rewardsOfTheDeleted").asInt()).isZero();
		assertThat(namesIn(read(THE_SUPERADMIN, "/api/roster/" + ids.get("treci") + "/referrals").path("brought")))
				.isEmpty();
	}

	/**
	 * THE BOOK, NEWEST FIRST (owner, 21.12.2026, N4), with what each line left behind summed by the server in the money
	 * of the line, and the newest line in his money of today ending on the number the column shows.
	 */
	@Test
	void theHistoryIsHisBookNewestFirstWithTheBalanceAfterEachLine() throws Exception {
		JsonNode book = read(THE_SUPERADMIN, "/api/roster/" + ids.get("petar") + "/balance");

		assertThat(linesOf(book)).containsExactly(
				"2026-12-14 reversal 2027 -1200.00 RSD after 1800.00 by Kasa Uplatic",
				"2026-12-12 overpayment 2027 1200.00 RSD after 3000.00 by Milena Savic",
				"2026-12-03 referral - 600.00 RSD after 1800.00 by Milena Savic for Teodora Simic 000058",
				"2026-11-20 referral - 600.00 RSD after 1200.00 by Milena Savic",
				"2026-11-12 referral - 600.00 RSD after 600.00 by Milena Savic for Luka Maric 000045");
		assertThat(book.path("balance").path("amount").decimalValue())
				.isEqualByComparingTo(rowOf(ids.get("petar")).path("balance").decimalValue())
				.isEqualByComparingTo(book.path("lines").get(0).path("after").decimalValue());
	}

	@Test
	void aChangeOfCountryIsTwoLinesAndEachMoneyIsSummedForItself() throws Exception {
		JsonNode book = read(THE_SUPERADMIN, "/api/roster/" + ids.get("ana") + "/balance");

		assertThat(linesOf(book)).containsExactly(
				"2026-12-01 conversion - 12.75 EUR after 12.75 by Ana Kovac",
				"2026-12-01 conversion - -1530.00 RSD after 0.00 by Ana Kovac",
				"2026-11-20 overpayment 2027 930.00 RSD after 1530.00 by Milena Savic",
				"2026-11-14 referral - 600.00 RSD after 600.00 by Milena Savic for Marko Babic 000033");
		assertThat(book.path("balance").path("amount").decimalValue()).isEqualByComparingTo("12.75");
		assertThat(book.path("balance").path("currency").asString()).isEqualTo("EUR");
		assertThat(rowOf(ids.get("ana")).path("balance").decimalValue()).isEqualByComparingTo("12.75");
	}

	@Test
	void theBookIsHisAndNobodyElses() throws Exception {
		assertThat(linesOf(read(THE_SUPERADMIN, "/api/roster/" + ids.get("treci") + "/balance")))
				.containsExactly("2026-11-01 overpayment 2027 500.00 RSD after 500.00 by Neko Treci",
						"2026-10-30 overpayment 2028 5.00 EUR after 5.00 by Neko Treci");
		assertThat(linesOf(read(THE_SUPERADMIN, "/api/roster/" + ids.get("sara") + "/balance")))
				.containsExactly("2026-11-30 referral - 600.00 RSD after 600.00 by Milena Savic for Vuk Vukovic 000070");
		assertThat(read(THE_SUPERADMIN, "/api/roster/" + ids.get("luka") + "/balance").path("lines")).isEmpty();
	}

	/** „Balans je veza čim knjiga ima bar jednu stavku” (the draft): a balance of nought earned and spent has a history. */
	@Test
	void theRowSaysWhetherTheBookHasALineAndNotWhetherTheBalanceIsNought() throws Exception {
		assertThat(rowOf(ids.get("stevan")).path("balance").decimalValue()).isEqualByComparingTo("0");
		assertThat(rowOf(ids.get("stevan")).path("balanceHistory").asBoolean()).isTrue();
		assertThat(rowOf(ids.get("luka")).path("balanceHistory").asBoolean()).isFalse();
		assertThat(rowOf(ids.get("petar")).path("balanceHistory").asBoolean()).isTrue();
	}

	/**
	 * „PUN IZNOS” AND „UMANJEN IZNOS” (owner, 21.12.2026, N8; the rule is the coordinator's derivation): what arrived
	 * plus what the balance pays for the season now, against what the price list charged with its fee.
	 */
	@Test
	void aSeasonOnAPaymentSaysWhetherItWasAcceptedShortAndNoOtherSeasonDoes() throws Exception {
		assertThat(reducedOf("luka")).as("all of it arrived").isEqualTo("false");
		assertThat(reducedOf("short")).as("4.200 of 4.800 and nothing from the balance").isEqualTo("true");
		assertThat(reducedOf("toppedUp")).as("4.200 and 600 from the balance").isEqualTo("false");
		assertThat(reducedOf("otherMoney")).as("4.000 and 6,67 EUR, which is 800,40 RSD").isEqualTo("false");
		assertThat(reducedOf("givenBack")).as("the 600 the balance paid was given back").isEqualTo("true");

		JsonNode exempt = rowOf(ids.get("teodora")).path("memberships").get(0);

		assertThat(exempt.path("basis").asString()).isEqualTo("feeExempt");
		assertThat(exempt.has("reduced")).as("an exemption is neither").isFalse();
	}

	private String reducedOf(String who) throws Exception {
		JsonNode held = rowOf(ids.get(who)).path("memberships").get(0);

		assertThat(held.path("basis").asString()).isEqualTo("payment");

		return held.path("reduced").toString();
	}

	private JsonNode rowOf(long competitorId) throws Exception {
		return StreamSupport.stream(read(THE_SUPERADMIN, "/api/roster").path("competitors").spliterator(), false)
				.filter(one -> one.path("competitorId").asLong() == competitorId)
				.findFirst().orElseThrow(() -> new AssertionError("no " + competitorId + " on the list"));
	}

	private static List<String> namesIn(JsonNode brought) {
		return StreamSupport.stream(brought.spliterator(), false)
				.map(one -> one.path("firstName").asString() + " " + one.path("lastName").asString()).toList();
	}

	private static List<String> linesOf(JsonNode book) {
		List<String> lines = new ArrayList<>();

		for (JsonNode one : book.path("lines")) {
			JsonNode referred = one.path("referred");

			lines.add(one.path("on").asString() + " " + one.path("reason").asString() + " "
					+ (one.has("season") ? one.path("season").asString() : "-") + " "
					+ cents(one.path("amount")) + " " + one.path("currency").asString()
					+ " after " + cents(one.path("after"))
					+ " by " + one.path("recordedBy").asString()
					+ (referred.isMissingNode() ? "" : " for " + referred.path("firstName").asString() + " "
							+ referred.path("lastName").asString() + " " + referred.path("memberNumber").asString()));
		}

		return lines;
	}

	/** A number as the window writes it, in cents: what the wire carries loses its trailing noughts. */
	private static String cents(JsonNode amount) {
		return amount.decimalValue().setScale(2, RoundingMode.UNNECESSARY).toPlainString();
	}

	private JsonNode read(String email, String at) throws Exception {
		MockHttpServletResponse answer = ask(email, at);

		assertThat(answer.getStatus()).as("%s asked by %s", at, email).isEqualTo(200);

		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private MockHttpServletResponse ask(String email, String at) throws Exception {
		return http.perform(get(at).cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse();
	}

	private long competitor(String number, String first, String last, String country) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'M', date '1990-05-05',"
						+ " (select id from place where country_id = (select id from country where code = ?)"
						+ " order by rank limit 1), 2027,"
						+ " substr(md5(random()::text), 1, 16), '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, last, country)
				.query(Long.class).single();
	}

	private long brought(long competitor, long referrer) {
		db.sql("update competitor set referred_by = ? where id = ?").params(referrer, competitor).update();

		return competitor;
	}

	private void account(String email, long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, created_at,"
						+ " email_confirmed_at, password_hash, mail_language)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = 'competitor'), ?,"
						+ " timestamptz '2026-11-01 10:00:00+00', timestamptz '2026-11-01 11:00:00+00',"
						+ " '{bcrypt}probni', 'sr')")
				.params(email, competitor).update();
	}

	private void payment(long competitor, int season, String currency, String amount, String fee, String received) {
		long payment = db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method,"
						+ " state, recorded_at, recorded_by_name, received)"
						+ " values (?, ?, (select id from price_row order by sort_order limit 1), ?::numeric, ?,"
						+ " ?::numeric, 'ips', 'recorded', timestamptz '2026-11-02 09:00:00+00', 'Blagajnik Probni',"
						+ " ?::numeric) returning id")
				.params(competitor, season, amount, currency, fee, received).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, ?, 'payment', ?)")
				.params(competitor, season, payment).update();
	}

	private void line(long competitor, String amount, String currency, String reason, Integer season, Long referred,
			String at, String by) {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, referred_competitor_id,"
						+ " occurred_at, recorded_by_name) values (?, ?::numeric, ?, ?, ?, ?, ?::timestamptz, ?)")
				.params(competitor, amount, currency, reason, season, referred, at, by).update();
	}

	private void staff(String email, String role, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?))")
				.params(email, role).update();

		if (right != null) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}

		sessions.put(email, ASessionOfACase.openForAnyDay(db, email));
	}
}
