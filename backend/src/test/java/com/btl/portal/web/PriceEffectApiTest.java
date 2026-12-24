package com.btl.portal.web;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * GET /api/pricing/standing: WHOSE AMOUNT A CHANGE OF A PRICE WOULD MOVE, and what stands, starts and is locked.
 *
 * <p><b>The number is measured against the members' own screens</b>: each of them reads „Moja članarina” here, and the
 * count has to be the number of those whose amount moves when the price does.
 *
 * <p>The clock stands on 5 December 2027: the period {@code regular} (40 EUR, 4.800 RSD), the season 2028, the junior
 * level 20 EUR and 2.400 RSD.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class PriceEffectApiTest {

	private static final String STANDING = "/api/pricing/standing";

	private static final Instant IN_DECEMBER = Instant.parse("2027-12-05T10:00:00Z");

	private static final String MAY = "sme-cenovnik@primer.rs";

	/** Holds the same right and has another name. */
	private static final String ANOTHER = "druga-osoba-cenovnik@primer.rs";

	/** Every right that reads money or members, and not this one. */
	private static final String HOLDS_THE_OTHERS = "sme-ostalo@primer.rs";

	private static final String A_GROWN_UP = "1990-05-05";

	private static final String A_JUNIOR = "2018-05-05";

	private static final String THE_MODERATOR = "'Blagajnik Probni'";

	private static final String WHEN = "timestamptz '2027-11-01 10:00:00+00'";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	/** Everybody with an account, by what he is; each signs in as {@link #addressOf}. */
	private final Map<String, String> sessions = new TreeMap<>();

	private int born;

	static final class AClockTheCaseMoves extends Clock {

		private volatile Instant now = Instant.parse("2027-10-15T10:00:00Z");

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
	static class TheClockThisFileUses {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves();
		}
	}

	/**
	 * EVERY WAY TO OWE AND NOT TO OWE, each said once and the ordinary one several times over, so that no count is the
	 * count of one man and none of the seven rows carries the same numbers as another.
	 */
	@BeforeEach
	void everyWayToOweAndNotToOwe() {
		clock.moveTo(IN_DECEMBER);
		account(MAY, "moderator", null);
		account(HOLDS_THE_OTHERS, "moderator", null);
		ticked(MAY, "entity:pricing");
		account(ANOTHER, "moderator", null);
		db.sql("update account set first_name = 'Druga', last_name = 'Osoba' where email = ?").param(ANOTHER).update();
		ticked(ANOTHER, "entity:pricing");
		for (String other : List.of("entity:members", "queue:payments", "entity:pages")) {
			ticked(HOLDS_THE_OTHERS, other);
		}

		/* A NUMBER AND NO ACCOUNT IS ON THE LIST; NEITHER IS A RUNNER OF OLD RESULTS AND IS NOT. */
		competitor("history", null, "RS", A_GROWN_UP);
		competitor("noAccount", "009999", "RS", A_GROWN_UP);

		member("owes", "RS", A_GROWN_UP);

		long inPart = member("inPart", "RS", A_GROWN_UP);
		balance(inPart, "RSD", 600, "referral");
		payment(inPart, 2028, "regular", "RSD", 0, "awaited");

		balance(member("covered", "RS", A_GROWN_UP), "RSD", 5000, "overpayment");

		member("junior", "RS", A_JUNIOR);
		balance(member("coveredJunior", "RS", A_JUNIOR), "RSD", 2400, "overpayment");

		payment(member("abroad", "HR", A_GROWN_UP), 2027, "early", "EUR", 0, "recorded");
		long abroadInPart = member("abroadInPart", "HR", A_GROWN_UP);
		balance(abroadInPart, "EUR", 5, "overpayment");
		promised(abroadInPart, 2028, 5, "EUR");
		/* A FEE ON ITS WAY IS NOT WRITTEN DOWN YET. */
		payment(abroadInPart, 2028, "regular", "EUR", 3, "awaited");
		balance(member("abroadCovered", "HR", A_GROWN_UP), "EUR", 100, "overpayment");
		member("abroadJunior", "HR", A_JUNIOR);

		/* HIS CODE WAS PREPARED WHILE HE HELD 600, and his book has grown past the whole fee since: the code stands. */
		long prepared = member("prepared", "RS", A_GROWN_UP);
		balance(prepared, "RSD", 9000, "overpayment");
		promised(prepared, 2028, 600, "RSD");

		/* A CODE FOR ANOTHER SEASON IS NOT A CODE FOR THIS ONE. */
		long lastYear = member("lastYear", "RS", A_GROWN_UP);
		promised(lastYear, 2027, 0, "RSD");
		payment(lastYear, 2027, "regular", "RSD", 0, "recorded");
		payment(lastYear, 2028, "regular", "RSD", 0, "cancelled");

		long paid = member("paid", "RS", A_GROWN_UP);
		holdsOn(paid, payment(paid, 2028, "regular", "RSD", 0, "recorded"));
		long paidAbroad = member("paidAbroad", "HR", A_GROWN_UP);
		holdsOn(paidAbroad, payment(paidAbroad, 2028, "regular", "EUR", 3, "recorded"));
		HeldOn.season(db, member("exempt", "RS", A_GROWN_UP), 2028, "feeExempt");

		/* EXEMPT LAST SEASON OWES THIS ONE, and his town is typed by hand, so his country is on his own row. */
		long exemptLastYear = member("exemptLastYear", "RS", A_GROWN_UP);
		HeldOn.season(db, exemptLastYear, 2027, "feeExempt");
		db.sql("update competitor set place_id = null, city = 'Selo', country_id ="
				+ " (select id from country where code = 'RS') where id = ?").param(exemptLastYear).update();
	}

	@Test
	void eachRowCountsWhoeverItBillsNowByHisMoneyAndWhatIsAlreadyWrittenDown() throws Exception {
		JsonNode standing = standing();

		assertThat(counts(standing)).containsExactly(
				"early RSD 0/0/0 EUR 0/0/0 recorded 1",
				/* owes, inPart, prepared, lastYear, exemptLastYear, noAccount; covered. abroad, abroadInPart; abroadCovered. */
				"regular RSD 6/1/1 EUR 2/1/1 recorded 3",
				"late RSD 0/0/0 EUR 0/0/0 recorded 0",
				"season RSD 0/0/0 EUR 0/0/0 recorded 0",
				"junior RSD 1/0/1 EUR 1/0/0 recorded 0",
				/* THE FEE IS ON THE THREE TRANSFERS FROM ABROAD, whichever row the membership is on. */
				"processing RSD 0/0/0 EUR 3/1/1 recorded 1",
				"referral RSD 0/0/0 EUR 0/0/0 recorded 1");
		assertThat(standing.path("seasonOnSale").asInt()).isEqualTo(2028);
	}

	/** AND EVERY ONE OF THOSE NUMBERS IS WHAT THE MEMBERS THEMSELVES ARE SHOWN, one screen at a time. */
	@Test
	void theCountIsTheNumberOfMembersWhoseOwnScreenAsksForMoneyOnThatRow() throws Exception {
		JsonNode before = standing();
		Map<String, Integer> shown = new TreeMap<>();

		for (String who : sessions.keySet().stream().filter(one -> !one.contains("@")).toList()) {
			JsonNode his = screenOf(who);

			if (isBilled(his)) {
				boolean asked = his.path("toTransfer").path("amount").asDouble() > 0;

				shown.merge(his.path("priceKey").asString() + " " + his.path("toTransfer").path("currency").asString()
						+ (asked ? " asked" : " not asked"), 1, Integer::sum);
			}
		}

		/* THE ONE WITH NO ACCOUNT HAS NO SCREEN and is in the count. */
		shown.merge("regular RSD asked", 1, Integer::sum);

		Map<String, Integer> counted = new TreeMap<>();
		for (String key : List.of("early", "regular", "late", "season", "junior")) {
			for (String money : List.of("RSD", "EUR")) {
				JsonNode members = members(before, key, money);
				counted.merge(key + " " + money + " asked", members.path("owing").asInt(), Integer::sum);
				counted.merge(key + " " + money + " not asked", members.path("nothingToTransfer").asInt(), Integer::sum);
			}
		}
		counted.values().removeIf(none -> none == 0);

		assertThat(counted).isEqualTo(shown);

		/* AND HAVING LOOKED, each of them has a code prepared: the one thing their looking changed. */
		JsonNode after = standing();
		assertThat(members(after, "regular", "RSD").toString()).isEqualTo(
				"{\"owing\":6,\"codePrepared\":5,\"nothingToTransfer\":1}");
		assertThat(members(after, "junior", "EUR").toString()).isEqualTo(
				"{\"owing\":1,\"codePrepared\":1,\"nothingToTransfer\":0}");
	}

	/**
	 * THE AGE IS MEASURED IN THE SEASON BEING PAID FOR, 2028, while 2027 still runs: born in 2013 he is fifteen in it
	 * and a junior, born in 2012 he is not, though in the season that runs he still would be.
	 */
	@Test
	void theJuniorLevelIsAskedOfTheSeasonOnSale() throws Exception {
		member("lastJuniorYear", "RS", "2013-05-05");
		member("firstGrownYear", "RS", "2012-05-05");

		assertThat(screenOf("lastJuniorYear").path("priceKey").asString()).isEqualTo("junior");
		assertThat(screenOf("firstGrownYear").path("priceKey").asString()).isEqualTo("regular");

		assertThat(counts(standing())).contains("regular RSD 7/2/1 EUR 2/1/1 recorded 3",
				"junior RSD 2/1/1 EUR 1/0/0 recorded 0");
	}

	/**
	 * A PROMISE IN A MONEY HE IS NOT BILLED IN, which a look racing a change of country can leave behind, is no promise:
	 * both screens answer, with today's amount, and his next look writes one in his own money, which then stands.
	 */
	@ParameterizedTest
	@CsvSource({"HR, EUR, 5, RSD, 600, 35", "RS, RSD, 600, EUR, 5, 4200"})
	void aPromiseInAnotherMoneyIsNoPromise(String country, String his, int held, String other, int stale, int owed)
			throws Exception {
		long moved = member("moved", country, A_GROWN_UP);
		balance(moved, his, held, "overpayment");
		JsonNode without = members(standing(), "regular", his);
		promised(moved, 2028, stale, other);
		Logger invoice = (Logger) LoggerFactory.getLogger(MembershipInvoice.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();
		heard.start();
		invoice.addAppender(heard);

		try {
			assertThatCode(() -> assertThat(members(standing(), "regular", his)).isEqualTo(without))
					.as("one promise in another money took the whole answer down").doesNotThrowAnyException();
			/* And a second reading of the window says nothing the first did not. */
			standing();
		} finally {
			invoice.detachAppender(heard);
		}

		assertThat(heard.list).extracting(ILoggingEvent::getFormattedMessage).containsExactly("competitor " + moved
				+ " holds a promise in " + other + " and is billed in " + his + "; it is not counted");

		assertThatCode(() -> assertThat(screenOf("moved").path("toTransfer").path("amount").asInt()).isEqualTo(owed))
				.as("his own screen").doesNotThrowAnyException();
		assertThat(members(standing(), "regular", his).path("codePrepared").asInt())
				.isEqualTo(without.path("codePrepared").asInt() + 1);

		balance(moved, his, 1, "overpayment");

		assertThat(screenOf("moved").path("toTransfer").path("amount").asInt()).as("the new promise stands")
				.isEqualTo(owed);
	}

	/**
	 * THE LINE IN THE LOG IS ONE FOR A MEMBER AND A MONEY: a second member in the same money is told of too, and so is
	 * the same member once he holds a promise in the other money (a change of country and back leaves one behind).
	 */
	@Test
	void theLogSaysItOnceForEachMemberAndEachMoney() throws Exception {
		long first = member("first", "HR", A_GROWN_UP);
		long second = member("second", "HR", A_GROWN_UP);

		for (long one : new long[] {first, second}) {
			balance(one, "EUR", 5, "overpayment");
			promised(one, 2028, 600, "RSD");
		}

		Logger invoice = (Logger) LoggerFactory.getLogger(MembershipInvoice.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();
		heard.start();
		invoice.addAppender(heard);

		try {
			standing();
			/* He moves to Serbia, with money on the book in it and a promise still in the euros. */
			db.sql("update competitor set place_id = (select p.id from place p join country c on c.id = p.country_id"
					+ " where c.code = 'RS' order by p.rank limit 1) where id = ?").param(first).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(first).update();
			db.sql("delete from balance_promise where competitor_id = ?").param(first).update();
			balance(first, "RSD", 600, "overpayment");
			promised(first, 2028, 5, "EUR");
			standing();
		} finally {
			invoice.detachAppender(heard);
		}

		assertThat(heard.list).extracting(ILoggingEvent::getFormattedMessage).containsExactlyInAnyOrder(
				"competitor " + first + " holds a promise in RSD and is billed in EUR; it is not counted",
				"competitor " + second + " holds a promise in RSD and is billed in EUR; it is not counted",
				"competitor " + first + " holds a promise in EUR and is billed in RSD; it is not counted");
	}

	/** THE PROMISE OF THE WINDOW: change the price and exactly that many of them are asked for another amount. */
	@Test
	void aChangedPriceMovesTheAmountOfExactlyTheMembersThatWereCounted() throws Exception {
		JsonNode counted = standing();
		Map<String, String> before = everyScreen(his -> his.path("toTransfer").toString());

		assertThat(change("regular", "41", "4900")).isEqualTo(200);

		Map<String, String> after = everyScreen(his -> his.path("toTransfer").toString());

		assertThat(whoseDiffers(before, after)).containsExactly("abroad", "abroadInPart", "exemptLastYear", "inPart",
				"lastYear", "owes", "prepared");
		assertThat(whoseDiffers(before, after)).as("the count and the screens disagree about how many")
				.hasSize(members(counted, "regular", "RSD").path("owing").asInt() - 1
						+ members(counted, "regular", "EUR").path("owing").asInt());

		/* AND A PRICE THE BALANCE NO LONGER COVERS ASKS THE ONE WHO WAS NOT ASKED. */
		assertThat(change("regular", "41", "6000")).isEqualTo(200);
		assertThat(members(standing(), "regular", "RSD").path("nothingToTransfer").asInt()).isZero();
		assertThat(members(standing(), "regular", "RSD").path("owing").asInt()).isEqualTo(7);
	}

	@Test
	void aChangedFeeMovesExactlyTheTransfersFromAbroad() throws Exception {
		JsonNode counted = standing();
		Map<String, String> before = everyScreen(his -> his.path("processingFeeEur").toString());

		assertThat(change("processing", "4", null)).isEqualTo(200);

		assertThat(whoseDiffers(before, everyScreen(his -> his.path("processingFeeEur").toString())))
				.containsExactly("abroad", "abroadInPart", "abroadJunior")
				.hasSize(members(counted, "processing", "EUR").path("owing").asInt());

		/* A FEE OF NOUGHT STILL COUNTS THEM: it is the transfer it is charged on, and it may be raised again. */
		assertThat(change("processing", "0", null)).isEqualTo(200);
		assertThat(members(standing(), "processing", "EUR").path("owing").asInt()).isEqualTo(3);
	}

	/** A free row asks nobody for anything, and whoever is billed by it is still told of. */
	@Test
	void aFreeRowLeavesNobodyOwingAndEverybodyCounted() throws Exception {
		assertThat(change("regular", "0", "0")).isEqualTo(200);

		assertThat(counts(standing())).contains("regular RSD 0/0/7 EUR 0/0/3 recorded 3",
				"junior RSD 1/0/1 EUR 1/0/0 recorded 0", "processing RSD 0/0/0 EUR 1/0/3 recorded 1");
	}

	/** THE ANSWER IS OF ONE MOMENT AND SAYS WHICH: what moves afterwards is in the next one. */
	@Test
	void aBalanceThatMovesAfterTheCountIsInTheNextOneAndBothSayWhen() throws Exception {
		JsonNode first = standing();

		clock.moveTo(IN_DECEMBER.plusSeconds(7));
		balance(idOf("owes"), "RSD", 4800, "overpayment");
		JsonNode second = standing();

		assertThat(first.path("countedAt").asString()).isEqualTo("2027-12-05T10:00:00Z");
		assertThat(second.path("countedAt").asString()).isEqualTo("2027-12-05T10:00:07Z");
		assertThat(members(first, "regular", "RSD").path("owing").asInt()).isEqualTo(6);
		assertThat(members(second, "regular", "RSD").path("owing").asInt()).isEqualTo(5);
		assertThat(members(second, "regular", "RSD").path("nothingToTransfer").asInt()).isEqualTo(2);
	}

	/**
	 * WHAT STANDS, WHAT IS NEXT AND WHAT IS LOCKED, ON BOTH SIDES OF EVERY LINE and in Belgrade's midnight: each pair of
	 * rows below is one second apart, and in UTC both seconds of a pair are the same day.
	 */
	@ParameterizedTest
	@CsvSource({
			/* The first sale of all, 15 October 2026, whose October is billed by the list of November. */
			"2026-10-20T10:00:00Z, 2027, early,   regular, 2026-12-01, 2027, true,  2027-01-01",
			"2027-11-20T22:59:59Z, 2027, season,  early,   2027-11-21, 2028, false, 2027-11-21",
			"2027-11-20T23:00:00Z, 2028, early,   regular, 2027-12-01, 2028, true,  2028-01-01",
			"2027-12-31T22:59:59Z, 2028, regular, late,    2028-01-01, 2028, true,  2028-01-01",
			"2027-12-31T23:00:00Z, 2028, late,    season,  2028-04-01, 2028, false, 2028-11-21",
			"2028-03-31T21:59:59Z, 2028, late,    season,  2028-04-01, 2028, false, 2028-11-21",
			"2028-03-31T22:00:00Z, 2028, season,  early,   2028-11-21, 2029, false, 2028-11-21"
	})
	void theRowInForceTheNextOneAndTheLockFollowTheDayInBelgrade(Instant at, int season, String inSale, String next,
			String startsOn, int forSeason, boolean locked, String lockMovesOn) throws Exception {
		clock.moveTo(at);
		JsonNode standing = standing();

		assertThat(standing.path("seasonOnSale").asInt()).isEqualTo(season);
		assertThat(standing.path("nextPeriod").toString())
				.isEqualTo("{\"key\":\"" + next + "\",\"startsOn\":\"" + startsOn + "\"}");
		assertThat(row(standing, next).path("startsForSeason").asInt()).isEqualTo(forSeason);

		for (JsonNode row : standing.path("rows")) {
			String key = row.path("key").asString();
			boolean aPeriod = "period".equals(row.path("kind").asString());
			boolean theReferral = "referral".equals(key);

			assertThat(row.path("inSaleNow").asBoolean()).as("%s in sale at %s", key, at)
					.isEqualTo(aPeriod ? key.equals(inSale) : !theReferral);

			/* AND THE BILLS ARE READ ON THE SAME DAY AS THE LIST: nobody stands on a period that is not in sale. */
			if (aPeriod) {
				assertThat(row.path("inDinars").path("owing").asInt() > 0).as("%s bills somebody at %s", key, at)
						.isEqualTo(key.equals(inSale));
			}

			assertThat(row.path("startsOn").isNull()).as("%s says when it starts", key)
					.isEqualTo(!aPeriod || key.equals(inSale));
			assertThat(row.path("startsForSeason").isNull()).isEqualTo(row.path("startsOn").isNull());
			assertThat(row.path("locked").asBoolean()).as("%s locked at %s", key, at).isEqualTo(theReferral && locked);
			assertThat(row.path("lockMovesOn").isNull()).isEqualTo(!theReferral);
			/* ONE AMOUNT FOR EVERY SEASON: while it may be set, it moves the season on sale with the next one. */
			assertThat(row.path("alsoMovesSeason").toString()).as("the season %s also moves at %s", key, at)
					.isEqualTo(theReferral && !locked ? String.valueOf(season) : "null");
		}

		assertThat(row(standing, "referral").path("lockMovesOn").asString()).isEqualTo(lockMovesOn);
	}

	/** THE SEASON CHANGES WHO IS COUNTED, not only what is printed: a second before the window it is still 2027's. */
	@Test
	void whoOwesIsAskedOfTheSeasonOnSaleAtThatMoment() throws Exception {
		clock.moveTo(Instant.parse("2027-11-20T22:59:59Z"));

		/* 2027 IS HELD BY exemptLastYear ALONE; paid, exempt and paidAbroad hold 2028. The code of „prepared” is for 2028,
		   so his 9.000 covers this one, and the code of „lastYear” is for this one. */
		assertThat(counts(standing())).contains("season RSD 6/1/2 EUR 3/0/1 recorded 0",
				"processing RSD 0/0/0 EUR 4/0/1 recorded 1");
	}

	/** The eight fields both lists carry are one reading of one table. */
	@Test
	void theRowsSayWhatThePublicListSays() throws Exception {
		JsonNode open = read(http.perform(get("/api/pricing")).andReturn().getResponse());
		JsonNode standing = standing();

		assertThat(standing.path("rows")).hasSameSizeAs(open).hasSize(7);

		for (int i = 0; i < open.size(); i++) {
			for (String field : List.of("key", "kind", "from", "to", "eur", "rsd", "ranking", "label")) {
				assertThat(standing.path("rows").path(i).path(field)).as("%s of row %s", field, i)
						.isEqualTo(open.path(i).path(field));
			}
		}
	}

	/**
	 * NOT ONE ROW OF NOT ONE TABLE. PostgreSQL's own count of what this transaction has written, over every table there
	 * is; the last line is the proof that the count sees a write at all.
	 */
	@Test
	void theCountWritesNothingAnywhere() throws Exception {
		String before = whatThisTransactionWrote();

		standing();

		assertThat(whatThisTransactionWrote()).isEqualTo(before);

		screenOf("owes");
		assertThat(whatThisTransactionWrote()).as("a first look writes a promise, and the count of writes missed it")
				.isNotEqualTo(before);
	}

	/** A THOUSAND MEMBERS COST AS MANY STATEMENTS AS SIXTEEN, and not a statement each. */
	@Test
	void aThousandMembersAreCountedInAsManyStatementsAsAFew() throws Exception {
		List<String> few = statementsOf(this::standing);

		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, first_season,"
				+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
				+ " health_statement_at) select lpad((20000 + n)::text, 6, '0'), 'Hiljaditi', 'Probni', 'M',"
				+ " date '1990-01-01', (select id from place where country_id = (select id from country where code = 'RS')"
				+ " order by rank limit 1), 2027, lpad(to_hex(900000 + n), 16, '0'), '', false, 'none', 'Otac', 'Ulica 1',"
				+ " 'M', " + WHEN + " from generate_series(1, 1000) n").update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at, recorded_by_name)"
				+ " select id, 600, 'RSD', 'overpayment', 2027, " + WHEN + ", " + THE_MODERATOR + " from competitor"
				+ " where first_name = 'Hiljaditi'").update();
		db.sql("insert into balance_promise (competitor_id, season, amount, currency, promised_at)"
				+ " select id, 2028, 600, 'RSD', " + WHEN + " from competitor where first_name = 'Hiljaditi'").update();

		Instant started = Instant.now();
		List<String> many = statementsOf(this::standing);
		Duration took = Duration.between(started, Instant.now());

		System.out.println("PRICE EFFECT: 1000 members more, " + many.size() + " statements, " + took.toMillis() + " ms");

		assertThat(many).isEqualTo(few);
		assertThat(few).as("the appender heard nothing").isNotEmpty();
		assertThat(members(standing(), "regular", "RSD").toString()).isEqualTo(
				"{\"owing\":1006,\"codePrepared\":1001,\"nothingToTransfer\":1}");
	}

	/**
	 * WHO MAY, AND NOBODY IS NAMED TO HIM. The right over the price list counts who has not paid and does not learn who
	 * he is; the rights that may know that are not the right this address asks for.
	 */
	@Test
	void onlyTheRightOverThePriceListReadsItAndItNamesNobody() throws Exception {
		assertThat(http.perform(get(STANDING)).andReturn().getResponse().getStatus()).isEqualTo(401);
		assertThat(as(HOLDS_THE_OTHERS, get(STANDING)).getStatus()).isEqualTo(404);
		assertThat(as("owes", get(STANDING)).getStatus()).isEqualTo(404);

		MockHttpServletResponse answered = as(MAY, get(STANDING));

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(answered.getContentAsString(StandardCharsets.UTF_8)).doesNotContain("Dugujić", "009999", "primer.rs");
		assertThat(standing().path("rows").path(0).propertyNames()).containsExactlyInAnyOrder("key", "label", "kind",
				"from", "to", "eur", "rsd", "ranking", "inSaleNow", "startsOn", "startsForSeason", "locked", "lockMovesOn",
				"alsoMovesSeason", "inDinars", "inEuro", "recorded", "lastChange");
	}

	/**
	 * THE HISTORY, one change after another: both amounts, the euro alone, the dinars alone, the name alone (by one
	 * capital letter), and back to the first price. Each line says who, when and the whole row on both sides, and a change
	 * of another row by somebody else stands between them.
	 */
	@Test
	void everyChangeIsRememberedWithWhoWhenAndTheRowOnBothSides() throws Exception {
		Instant first = IN_DECEMBER;

		assertThat(changesOf("regular")).isEmpty();
		assertThat(row(standing(), "regular").path("lastChange").isNull()).isTrue();

		change(MAY, "regular", "Decembar", "41", "4900");
		clock.moveTo(first.plusSeconds(1));
		change(ANOTHER, "processing", "Taksa", "4", null);
		change(ANOTHER, "regular", "Decembar", "42", "4900");
		clock.moveTo(first.plusSeconds(2));
		change(MAY, "regular", "Decembar", "42", "5000");
		/* THE CLOCK GOES BACK, and the order of the changes does not. */
		clock.moveTo(first.minusSeconds(60));
		change(MAY, "regular", "decembar", "42", "5000");
		clock.moveTo(first.plusSeconds(4));
		change(MAY, "regular", "Decembar", "40", "4800");

		assertThat(changesOf("regular")).containsExactly(
				"2027-12-05T10:00:04Z Probni Probic: decembar 42.0/5000.0 -> Decembar 40.0/4800.0",
				"2027-12-05T09:59:00Z Probni Probic: Decembar 42.0/5000.0 -> decembar 42.0/5000.0",
				"2027-12-05T10:00:02Z Probni Probic: Decembar 42.0/4900.0 -> Decembar 42.0/5000.0",
				"2027-12-05T10:00:01Z Druga Osoba: Decembar 41.0/4900.0 -> Decembar 42.0/4900.0",
				"2027-12-05T10:00:00Z Probni Probic: 1. do 31. decembra 40.0/4800.0 -> Decembar 41.0/4900.0");
		assertThat(changesOf("processing"))
				.containsExactly("2027-12-05T10:00:01Z Druga Osoba: Taksa za obradu plaćanja 3.0/null -> Taksa 4.0/null");

		assertThat(db.sql("select a.email from price_change c join account a on a.id = c.changed_by order by c.id")
				.query(String.class).list()).as("whose account made each of them")
				.containsExactly(MAY, ANOTHER, ANOTHER, MAY, MAY, MAY);

		JsonNode standing = standing();

		assertThat(said(row(standing, "regular").path("lastChange"))).isEqualTo(changesOf("regular").getFirst());
		assertThat(said(row(standing, "processing").path("lastChange"))).isEqualTo(changesOf("processing").getFirst());
		assertThat(row(standing, "early").path("lastChange").isNull()).as("a row nobody changed has no last change").isTrue();
		assertThat(changesOf("early")).isEmpty();
	}

	/** THE LAST CHANGE IS THE LAST ONE MADE, and here the clock says otherwise. */
	@Test
	void theLastChangeIsTheOneMadeLastAndNotTheOneWithTheLatestClock() throws Exception {
		change(MAY, "regular", "Decembar", "41", "4900");
		clock.moveTo(IN_DECEMBER.minusSeconds(60));
		change(MAY, "regular", "Decembar", "42", "4900");

		assertThat(said(row(standing(), "regular").path("lastChange")))
				.isEqualTo("2027-12-05T09:59:00Z Probni Probic: Decembar 41.0/4900.0 -> Decembar 42.0/4900.0");
	}

	/** A save that says what the row says is answered as before and is no change, however the numbers are written. */
	@ParameterizedTest
	@CsvSource({"40, 4800", "40.00, 4800.0", "4E1, 48E2"})
	void aSaveThatChangesNothingIsNotRemembered(String eur, String rsd) throws Exception {
		change(MAY, "regular", " 1. do 31. decembra ", eur, rsd);

		assertThat(changesOf("regular")).isEmpty();
	}

	/** A save that was refused changed nothing and is not remembered. */
	@Test
	void aRefusedSaveIsNotRemembered() throws Exception {
		assertThat(change("regular", "41.5", "4900")).isEqualTo(400);

		assertThat(changesOf("regular")).isEmpty();
	}

	/** THE ACCOUNT GOES AND THE CHANGE STAYS, under the name he had when he made it. */
	@Test
	void theChangeOutlivesTheAccountThatMadeIt() throws Exception {
		change(ANOTHER, "regular", "Decembar", "41", "4900");

		db.sql("update account set last_name = 'Preudata' where email = ?").param(ANOTHER).update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(ANOTHER)
				.update();
		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)").param(ANOTHER)
				.update();
		assertThat(db.sql("delete from account where email = ?").param(ANOTHER).update()).isOne();

		assertThat(changesOf("regular")).singleElement().asString().contains(" Druga Osoba: ");
		assertThat(said(row(standing(), "regular").path("lastChange"))).contains(" Druga Osoba: ");
	}

	/** The history is read with the right over the price list and no other, and of a row there is. */
	@Test
	void onlyTheRightOverThePriceListReadsTheHistory() throws Exception {
		String where = "/api/pricing/regular/changes";

		assertThat(http.perform(get(where)).andReturn().getResponse().getStatus()).isEqualTo(401);
		assertThat(as(HOLDS_THE_OTHERS, get(where)).getStatus()).isEqualTo(404);
		assertThat(as("owes", get(where)).getStatus()).isEqualTo(404);
		assertThat(as(MAY, get(where)).getStatus()).isEqualTo(200);
		assertThat(as(MAY, get("/api/pricing/nema-ga/changes")).getStatus()).isEqualTo(404);
	}

	private void change(String who, String key, String label, String eur, String rsd) throws Exception {
		assertThat(as(who, put("/api/pricing/" + key).with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"label\":\"" + label + "\",\"eur\":" + eur + ",\"rsd\":" + rsd + "}")).getStatus()).isEqualTo(200);
	}

	private List<String> changesOf(String key) throws Exception {
		MockHttpServletResponse answered = as(MAY, get("/api/pricing/" + key + "/changes"));

		assertThat(answered.getStatus()).isEqualTo(200);

		return StreamSupport.stream(read(answered).spliterator(), false).map(PriceEffectApiTest::said).toList();
	}

	private static String said(JsonNode change) {
		assertThat(change.path("before").path("key")).isEqualTo(change.path("after").path("key"));

		return change.path("changedAt").asString() + " " + change.path("changedBy").asString() + ": "
				+ said(change, "before") + " -> " + said(change, "after");
	}

	private static String said(JsonNode change, String side) {
		return change.path(side).path("label").asString() + " " + change.path(side).path("eur") + "/"
				+ change.path(side).path("rsd");
	}

	private JsonNode standing() throws Exception {
		MockHttpServletResponse answered = as(MAY, get(STANDING));

		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(200);

		return read(answered);
	}

	private JsonNode screenOf(String who) throws Exception {
		return read(as(who, get("/api/me/membership")));
	}

	/** The one freed of the season's fee is answered no bill at all, and the one who holds it is told he does. */
	private static boolean isBilled(JsonNode his) {
		return his.has("alreadyAMember") && !his.path("alreadyAMember").asBoolean();
	}

	private Map<String, String> everyScreen(Function<JsonNode, String> reading) throws Exception {
		Map<String, String> screens = new TreeMap<>();

		for (String who : sessions.keySet().stream().filter(one -> !one.contains("@")).toList()) {
			JsonNode his = screenOf(who);

			screens.put(who, isBilled(his) ? reading.apply(his) : "not billed");
		}

		return screens;
	}

	private static List<String> whoseDiffers(Map<String, String> before, Map<String, String> after) {
		return before.keySet().stream().filter(who -> !before.get(who).equals(after.get(who))).toList();
	}

	private int change(String key, String eur, String rsd) throws Exception {
		return as(MAY, put("/api/pricing/" + key).with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"label\":\"Probni naziv\",\"eur\":" + eur + ",\"rsd\":" + rsd + "}")).getStatus();
	}

	private MockHttpServletResponse as(String who, MockHttpServletRequestBuilder asking) throws Exception {
		return http.perform(asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(who)))).andReturn().getResponse();
	}

	private static JsonNode read(MockHttpServletResponse answered) throws Exception {
		return new ObjectMapper().readTree(answered.getContentAsString(StandardCharsets.UTF_8));
	}

	private static JsonNode row(JsonNode standing, String key) {
		return StreamSupport.stream(standing.path("rows").spliterator(), false)
				.filter(row -> key.equals(row.path("key").asString())).findFirst().orElseThrow();
	}

	private static JsonNode members(JsonNode standing, String key, String money) {
		return row(standing, key).path("RSD".equals(money) ? "inDinars" : "inEuro");
	}

	/** Every row as „key RSD owing/codePrepared/nothingToTransfer EUR the same recorded n”, in the order served. */
	private static List<String> counts(JsonNode standing) {
		return StreamSupport.stream(standing.path("rows").spliterator(), false)
				.map(row -> row.path("key").asString() + " RSD " + three(row.path("inDinars")) + " EUR "
						+ three(row.path("inEuro")) + " recorded " + row.path("recorded").asInt())
				.toList();
	}

	private static String three(JsonNode members) {
		return members.path("owing").asInt() + "/" + members.path("codePrepared").asInt() + "/"
				+ members.path("nothingToTransfer").asInt();
	}

	private String whatThisTransactionWrote() {
		return db.sql("select relname || ' ' || n_tup_ins || ' ' || n_tup_upd || ' ' || n_tup_del"
						+ " from pg_stat_xact_user_tables order by relname").query(String.class).list().stream()
				.collect(Collectors.joining(", "));
	}

	private interface Asking {
		Object ask() throws Exception;
	}

	private static List<String> statementsOf(Asking asking) throws Exception {
		Logger jdbc = (Logger) LoggerFactory.getLogger(JdbcTemplate.class);
		Level was = jdbc.getLevel();
		ListAppender<ILoggingEvent> heard = new ListAppender<>();
		heard.start();
		jdbc.setLevel(Level.DEBUG);
		jdbc.addAppender(heard);

		try {
			asking.ask();
		} finally {
			jdbc.detachAppender(heard);
			jdbc.setLevel(was);
		}

		return heard.list.stream().map(ILoggingEvent::getFormattedMessage)
				.filter(said -> said.startsWith("Executing prepared SQL statement"))
				/* `in (:ids)` is one statement whatever the number of question marks. */
				.map(said -> said.replaceAll("(\\?, )+\\?", "?")).toList();
	}

	private static String addressOf(String who) {
		return who + "@primer.rs";
	}

	private long member(String who, String country, String birth) {
		long id = competitor(who, null, country, birth);

		account(addressOf(who), "competitor", id);
		sessions.put(who, sessions.remove(addressOf(who)));

		return id;
	}

	private long competitor(String who, String number, String country, String birth) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, 'Dugujić', 'M', ?, (select id from place"
						+ " where country_id = (select id from country where code = ?) order by rank limit 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, who, Date.valueOf(LocalDate.parse(birth)), country, String.format("%016x", ++born))
				.query(Long.class).single();
	}

	private long idOf(String who) {
		return db.sql("select id from competitor where first_name = ?").param(who).query(Long.class).single();
	}

	private void account(String email, String role, Long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = ?), ?)").params(email, role, competitor).update();
		sessions.put(email, ASessionOfACase.openForAnyDay(db, email).secret());
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code) values"
				+ " ((select id from account where email = ?), ?)").params(email, right).update();
	}

	private void balance(long whose, String money, int amount, String reason) {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values (?, ?, ?, ?, ?, ?, " + WHEN + ", " + THE_MODERATOR + ")")
				.params(whose, amount, money, reason, "overpayment".equals(reason) ? 2027 : null,
						"referral".equals(reason) ? idOf("history") : null).update();
	}

	private void promised(long whom, int season, int amount, String money) {
		db.sql("insert into balance_promise (competitor_id, season, amount, currency, promised_at) values (?, ?, ?, ?, "
				+ WHEN + ")").params(whom, season, amount, money).update();
	}

	private long payment(long whose, int season, String row, String money, int fee, String state) {
		boolean awaited = "awaited".equals(state);
		Long change = !"cancelled".equals(state) ? null
				: db.sql("insert into membership_change (competitor_id, season, action, basis_before, basis_after,"
						+ " decided_by_name, decided_at, reason) values (?, ?, 'cancelled', 'payment', null, "
						+ THE_MODERATOR + ", " + WHEN + ", 'recordingError') returning id")
				.params(whose, season).query(Long.class).single();

		return db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state,"
						+ " recorded_at, recorded_by_name, received, cancelled_by_change) values (?, ?,"
						+ " (select id from price_row where key = ?), 40, ?, ?, 'ips', ?, "
						+ (awaited ? "null, null, null" : WHEN + ", " + THE_MODERATOR + ", 40") + ", ?) returning id")
				.params(whose, season, row, money, fee, state, change).query(Long.class).single();
	}

	private void holdsOn(long whose, long payment) {
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, 2028, 'payment', ?)")
				.params(whose, payment).update();
	}
}
