package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE LIST OF THE SCREEN „TAKMIČARI” ({@link RosterApi}, owner, 19.12.2026): who is on it, what each right
 * is served, and every kind of the work list in both of its states.
 *
 * <p><b>The day is 26.11.2027</b>, after the window of 2028 opened, so the season on sale (2028) is not the
 * season being run (2027): a member of 2027 who has not renewed is „not a member of the season on sale” and
 * still not a new registration, which is the state the decision of 19.12.2026 about reminders turns on.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class RosterApiTest {

	private static final Instant TODAY = Instant.parse("2027-11-26T10:00:00Z");

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi@primer.rs";

	private static final String OVER_THE_PAYMENTS = "moderator-uplate@primer.rs";

	private static final String OVER_THE_PROFILES = "moderator-profili@primer.rs";

	private static final String OVER_THE_EVENTS = "moderator-dogadjaji@primer.rs";

	private static final String A_COMPETITOR = "takmicar@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private final Map<String, Long> ids = new HashMap<>();

	@BeforeEach
	void everyKindOfCompetitor() {
		clock.moveTo(TODAY);

		/* A MEMBER OF 2027 WHO HAS NOT RENEWED, with a number and an approved bio and photo: a renewal, and no
		   reminder for him (owner, 19.12.2026, „Ko je bio član ranije sezone ... ne ulazi sam”). */
		long renewal = competitor("000004", "Rade", "Renic", "M", "dug opis", "+381 64 111 2222", true);
		/* `HeldOn` books the payment the season stands on, 30 EUR with a fee of 3; what arrived is made 31, a
		   reduced amount accepted, so „what arrived” and „what the price list charged” are two numbers. */
		HeldOn.season(db, renewal, 2027, "payment");
		db.sql("update payment set received = 31.00 where competitor_id = ?").param(renewal).update();
		account("rade@primer.rs", renewal, "2026-11-01 10:00:00+00", true, true);
		ids.put("renewal", renewal);

		/* A MEMBER OF 2028 ON AN EXEMPTION, with no account at all: on the list by his number. */
		long noAccount = competitor("000002", "Nada", "Nalogic", "F", "", null, false);
		HeldOn.season(db, noAccount, 2028, "feeExempt");
		ids.put("noAccount", noAccount);

		/* A NEW REGISTRATION, confirmed, never a member, registered nine days ago: a reminder from the
		   seventh day. */
		long fresh = competitor(null, "Sara", "Sveza", "F", "", "0641234567", false);
		account("sara@primer.rs", fresh, "2027-11-17 09:00:00+00", true, true);
		ids.put("fresh", fresh);

		/* A NEW REGISTRATION OF FIVE DAYS: not yet. */
		long tooSoon = competitor(null, "Tara", "Tek", "F", "", null, false);
		account("tara@primer.rs", tooSoon, "2027-11-21 09:00:00+00", true, true);
		ids.put("tooSoon", tooSoon);

		/* A REGISTRATION WHOSE LINK RAN OUT, and one whose link still holds. */
		long ranOut = competitor(null, "Uros", "Uzalud", "M", "", null, false);
		long ranOutAccount = account("uros@primer.rs", ranOut, "2027-11-08 09:00:00+00", false, true);
		/* TWO LINKS, BOTH RUN OUT: the task begins when the LAST one did, which is seven days after the last sending, and
		   NOT seven days after the registration (the 15th), so an end counted from the account is another moment. */
		link(ranOutAccount, "2027-11-12 09:00:00+00");
		link(ranOutAccount, "2027-11-17 09:00:00+00");
		ids.put("ranOut", ranOut);

		long stillGood = competitor(null, "Vida", "Vazi", "F", "", null, false);
		long stillGoodAccount = account("vida@primer.rs", stillGood, "2027-11-24 09:00:00+00", false, true);
		link(stillGoodAccount, "2027-11-17 09:00:00+00");
		link(stillGoodAccount, "2027-12-01 09:00:00+00");
		ids.put("stillGood", stillGood);

		/* A NEW REGISTRATION WHOSE MONEY ARRIVED ON A STATEMENT: a payment, and no reminder while it waits. */
		long paying = competitor(null, "Milica", "Tasic", "F", "", null, false);
		account("milica@primer.rs", paying, "2027-11-01 09:00:00+00", true, true);
		ids.put("paying", paying);

		/* AN ACCOUNT OLDER THAN THE DAY THE PORTAL KEPT: shown as 23.10.2026. */
		long older = competitor("000006", "Olga", "Ostala", "F", "", "+381 64 333 4444", false);
		/* A BOOK NEVER GOES BELOW NOUGHT: the season held on a balance stands on money credited first. */
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, 30.00, 'EUR', 'overpayment', 2027,"
						+ " timestamptz '2026-10-19 10:00:00+00', 'Blagajnik Probni')")
				.param(older).update();
		HeldOn.season(db, older, 2028, "balance");
		account("olga@primer.rs", older, null, true, true);
		ids.put("older", older);

		/* THE HISTORY OF RACES: a competitor with neither a number nor an account, and on no list. */
		ids.put("history", competitor(null, "Istorija", "Trka", "M", "", null, false));

		/* A BIO AND A PHOTO WAITING FOR THE RENEWAL. */
		waits(renewal, false, "2027-11-20 08:00:00+00");
		waits(renewal, true, "2027-11-22 08:00:00+00");

		/* A STATEMENT WITH TWO WAITING LINES: one names Milica Tasic and nobody else, the other names two
		   namesakes and so nobody yet. */
		/* One of the two registered yesterday, so she is on the list and has no task of her own: were a line with two
		   candidates read as hers, she would carry a payment. */
		long namesake = competitor(null, "Ana", "Dvojnik", "F", "", null, false);
		account("ana@primer.rs", namesake, "2027-11-25 09:00:00+00", true, true);
		competitor(null, "Ana", "Dvojnik", "F", "", null, false);
		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
						+ " values ('160-0000000000001-11', 7, date '2027-11-25', timestamptz '2027-11-25 07:00:00+00',"
						+ " 'Blagajnik Probni') returning id")
				.query(Long.class).single();
		ids.put("line", db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount,"
						+ " purpose, season) values (?, 1, 'NALOG-71', 'Milica Tasic', 4750.00, 'Clanarina', 2028)"
						+ " returning id")
				.param(statement).query(Long.class).single());
		db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose, season)"
						+ " values (?, 2, 'NALOG-72', 'Ana Dvojnik', 4800.00, 'Clanarina', 2028)")
				.param(statement).update();

		/* A LINE THAT IS ALREADY RECORDED: Olga holds 2028 and is the one member of her name, so the line is not
		   waiting for anybody and she carries no payment (the state of a line is `StatementApi`'s alone). */
		db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose, season)"
						+ " values (?, 3, 'NALOG-73', 'Olga Ostala', 4800.00, 'Clanarina', 2028)")
				.param(statement).update();

		/* A REGISTRATION WITH NO NUMBER THAT HOLDS A SEASON, which no route of the portal writes (a season is held
		   through a number) and the schema allows: not a man who was never a member, so no reminder however old. */
		long odd = competitor(null, "Petra", "Prosla", "F", "", null, false);
		HeldOn.season(db, odd, 2027, "feeExempt");
		account("petra@primer.rs", odd, "2027-11-01 09:00:00+00", true, true);
		ids.put("odd", odd);

		/* TWO REFERRALS: Sara and Petra came by the renewal's link, and only Petra ever held a membership, so only she
		   is counted (owner, 21.12.2026, P1; `TheMembersHeBroughtIn`). */
		db.sql("update competitor set referred_by = ? where id in (?, ?)").params(renewal, fresh, odd).update();

		staff(THE_SUPERADMIN, "superadmin", null);
		staff(OVER_THE_MEMBERS, "moderator", "entity:members");
		staff(OVER_THE_PAYMENTS, "moderator", "queue:payments");
		staff(OVER_THE_PROFILES, "moderator", "queue:profiles");
		staff(OVER_THE_EVENTS, "moderator", "entity:events");
		staff(A_COMPETITOR, "competitor", null);
	}

	@Test
	void aVisitorIsAskedToSignIn() throws Exception {
		assertThat(http.perform(get("/api/roster")).andReturn().getResponse().getStatus()).isEqualTo(401);
	}

	@Test
	void whoeverHoldsNoneOfTheThreeRightsIsToldThereIsNothingHere() throws Exception {
		for (String refused : List.of(A_COMPETITOR, OVER_THE_EVENTS)) {
			assertThat(http.perform(asking(refused)).andReturn().getResponse().getStatus()).as(refused).isEqualTo(404);
		}
	}

	@Test
	void everybodyWhoRegisteredOrWasGivenANumberIsOnItOnceAndTheHistoryOfRacesIsNot() throws Exception {
		JsonNode roster = rosterFor(THE_SUPERADMIN);

		assertThat(roster.path("seasonOnSale").asInt()).isEqualTo(2028);
		assertThat(names(roster)).containsExactlyInAnyOrder("Rade Renic", "Nada Nalogic", "Sara Sveza", "Tara Tek",
				"Uros Uzalud", "Vida Vazi", "Milica Tasic", "Olga Ostala", "Ana Dvojnik", "Petra Prosla");
	}

	@Test
	void theSuperadminIsServedEveryFieldTheScreenReads() throws Exception {
		/* A MEMBER WITH A NUMBER WHO HOLDS THE SEASON ON SALE, to whom no letter is offered: the first row of the served
		   file carries none. Rade, who has not renewed, is offered the reminder since 21.12.2026 (tačka g). */
		JsonNode renewal = row(rosterFor(THE_SUPERADMIN), "Olga Ostala");

		assertThat(Answers.fieldsOf(renewal)).isEqualTo(Answers.servedFieldsUnder("roster.json", "competitors"));
	}

	@Test
	void eachRightIsServedItsOwnColumnsAndNoOther() throws Exception {
		Set<String> always = Set.of("competitorId", "memberNumber", "firstName", "lastName", "gender", "registeredOn",
				"categories", "tasks");
		Set<String> money = Set.of("city", "country", "memberships", "payments", "changes", "currency", "expected",
				"price", "balance", "referrals", "balanceHistory");
		Set<String> picture = Set.of("bio", "photo");
		/* AND THE COLUMN AKCIJE (phase 4): the reset and every last sending; the letter itself is absent on this row, a
		   member with a number to whom no letter is offered (`RosterLetterApiTest` holds which row offers which). */
		Set<String> members = Set.of("phone", "viber", "invitation", "emailConfirmed", "mayBeDeleted",
				"aPaymentHoldsTheDeletion", "mayReset", "lastSent");

		assertThat(Answers.fieldsOf(row(rosterFor(OVER_THE_PROFILES), "Olga Ostala")))
				.containsExactlyInAnyOrderElementsOf(union(always, picture));
		assertThat(Answers.fieldsOf(row(rosterFor(OVER_THE_PAYMENTS), "Olga Ostala")))
				.containsExactlyInAnyOrderElementsOf(union(always, money));
		assertThat(Answers.fieldsOf(row(rosterFor(OVER_THE_MEMBERS), "Olga Ostala")))
				.containsExactlyInAnyOrderElementsOf(union(always, union(money, union(picture, members))));
	}

	@Test
	void theWorkListOfEachReaderHoldsOnlyTheTasksOfHisRight() throws Exception {
		assertThat(tasks(rosterFor(THE_SUPERADMIN))).isEqualTo(Map.of(
				"Rade Renic", List.of("bio 2027-11-20", "photo 2027-11-22"),
				"Sara Sveza", List.of("reminder 2027-11-24"),
				"Uros Uzalud", List.of("unconfirmed 2027-11-17"),
				"Milica Tasic", List.of("payment 2027-11-25")));
		assertThat(tasks(rosterFor(OVER_THE_PROFILES))).isEqualTo(Map.of(
				"Rade Renic", List.of("bio 2027-11-20", "photo 2027-11-22")));
		assertThat(tasks(rosterFor(OVER_THE_PAYMENTS))).isEqualTo(Map.of(
				"Milica Tasic", List.of("payment 2027-11-25")));
		/* THE PAYMENT TO THE MEMBERS AS WELL (owner, 19.12.2026: „Članstvo i uplate menja svako ko ima pravo nad
		   Članovima ili pravo nad Uplatama”; review of PR 930, S1). */
		assertThat(tasks(rosterFor(OVER_THE_MEMBERS))).isEqualTo(Map.of(
				"Sara Sveza", List.of("reminder 2027-11-24"),
				"Uros Uzalud", List.of("unconfirmed 2027-11-17"),
				"Milica Tasic", List.of("payment 2027-11-25")));
	}

	@Test
	void aPaymentTaskNamesItsLineAndWhatArrivedOnIt() throws Exception {
		JsonNode task = row(rosterFor(THE_SUPERADMIN), "Milica Tasic").path("tasks").get(0);

		assertThat(task.path("line").asLong()).isEqualTo(ids.get("line"));
		assertThat(task.path("amount").decimalValue()).isEqualByComparingTo("4750.00");
		assertThat(task.path("season").asInt()).as("„svaka uplata u prikazu nosi svoju godinu”").isEqualTo(2028);
	}

	/**
	 * THE SEASON A PAYMENT TASK NAMES IS ITS LINE'S, NOT THE SEASON ON SALE: a line taken for the season before (set as
	 * a taking of a year ago set it) is still her task, and it says that year, so the column draws it as „Uplata
	 * 2027” and not as the season shown (owner, 20.12.2026, „Sezone”).
	 */
	@Test
	void aPaymentTaskNamesTheSeasonOfItsLineAndNotTheSeasonOnSale() throws Exception {
		db.sql("update bank_statement_line set season = 2027 where id = ?").param(ids.get("line")).update();

		JsonNode task = row(rosterFor(THE_SUPERADMIN), "Milica Tasic").path("tasks").get(0);

		assertThat(task.path("kind").asString()).isEqualTo("payment");
		assertThat(task.path("season").asInt()).isEqualTo(2027);
	}

	/**
	 * „UPARENA NEPOTVRĐENA UPLATA BLOKIRA „OBRIŠI PRIJAVU” DOK SE NE RAZREŠI ILI ODVEŽE” (owner, 20.12.2026): Milica
	 * never became a member and would be deletable, but a line waits paired with her, so the row says the deletion
	 * waits on a payment instead of offering it. Sara, another registration with nothing waiting, is the second source:
	 * the flags are hers and not the table's. Once the line is unbound from Milica, the deletion is hers again.
	 */
	@Test
	void aRegistrationWithAPairedPaymentIsNotDeletableAndTheRowSaysWhy() throws Exception {
		JsonNode roster = rosterFor(OVER_THE_MEMBERS);

		assertThat(row(roster, "Milica Tasic").path("mayBeDeleted").asBoolean()).isFalse();
		assertThat(row(roster, "Milica Tasic").path("aPaymentHoldsTheDeletion").asBoolean()).isTrue();
		assertThat(row(roster, "Sara Sveza").path("mayBeDeleted").asBoolean()).isTrue();
		assertThat(row(roster, "Sara Sveza").path("aPaymentHoldsTheDeletion").asBoolean()).isFalse();
		assertThat(row(roster, "Rade Renic").path("aPaymentHoldsTheDeletion").asBoolean())
				.as("a member is no registration, whatever waits").isFalse();

		db.sql("insert into bank_statement_line_unbound (line_id, competitor_id, unbound_at, unbound_by_name)"
				+ " values (?, ?, now(), 'Blagajnik Probni')").params(ids.get("line"), ids.get("paying")).update();

		JsonNode unbound = rosterFor(OVER_THE_MEMBERS);

		assertThat(row(unbound, "Milica Tasic").path("mayBeDeleted").asBoolean()).isTrue();
		assertThat(row(unbound, "Milica Tasic").path("aPaymentHoldsTheDeletion").asBoolean()).isFalse();
		assertThat(row(unbound, "Milica Tasic").path("tasks").toString()).doesNotContain("payment");
	}

	@Test
	void aRenewalIsNotARemindedRegistrationAndNeitherIsAPaymentThatWaits() throws Exception {
		/* THE SOURCE REPLACED: were „never a member” read as „not a member of the season on sale”, the renewal
		   (000004, a member of 2027 only, on a day 2028 is on sale) would carry a reminder. */
		assertThat(row(rosterFor(THE_SUPERADMIN), "Rade Renic").path("tasks").toString()).doesNotContain("reminder");

		/* AND ONCE THE LINE IS SET ASIDE, MILICA IS A NEW REGISTRATION WITH NOTHING WAITING: the reminder is hers. */
		db.sql("update bank_statement_line set set_aside_at = timestamptz '2027-11-26 08:00:00+00',"
				+ " set_aside_by_name = 'Blagajnik Probni' where id = ?").param(ids.get("line")).update();

		assertThat(tasks(rosterFor(THE_SUPERADMIN)).get("Milica Tasic")).containsExactly("reminder 2027-11-08");
	}

	@Test
	void aLineAlreadyRecordedIsNobodysPaymentAndWhoHoldsASeasonIsNeverRemindedAsNew() throws Exception {
		JsonNode roster = rosterFor(THE_SUPERADMIN);

		assertThat(row(roster, "Olga Ostala").path("tasks")).isEmpty();
		assertThat(row(roster, "Petra Prosla").path("tasks")).isEmpty();
	}

	@Test
	void theBioAndThePhotoSayWhetherTheyWaitOnlyToTheProfiles() throws Exception {
		JsonNode toTheProfiles = row(rosterFor(OVER_THE_PROFILES), "Rade Renic");
		JsonNode toTheMembers = row(rosterFor(OVER_THE_MEMBERS), "Rade Renic");

		assertThat(toTheProfiles.path("bio").asString() + " " + toTheProfiles.path("photo").asString())
				.isEqualTo("waiting waiting");
		assertThat(toTheMembers.path("bio").asString() + " " + toTheMembers.path("photo").asString())
				.isEqualTo("approved approved");
		assertThat(row(rosterFor(OVER_THE_MEMBERS), "Sara Sveza").path("bio").asString()).isEqualTo("none");
	}

	@Test
	void theDayOfRegistrationIsKeptTheOlderAccountsDayAndNothingWithoutAnAccount() throws Exception {
		JsonNode roster = rosterFor(THE_SUPERADMIN);

		assertThat(row(roster, "Sara Sveza").path("registeredOn").asString()).isEqualTo("2027-11-17");
		assertThat(row(roster, "Olga Ostala").path("registeredOn").asString()).isEqualTo("2026-10-23");
		assertThat(row(roster, "Nada Nalogic").has("registeredOn")).isFalse();
		assertThat(row(roster, "Nada Nalogic").path("invitation").asString()).isEqualTo("noAccount");
	}

	/**
	 * A SEASON PAID AGAIN AFTER ITS PAYMENT WAS CANCELLED (V121) HAS TWO PAYMENTS, and the membership names one: the
	 * column reads the one it stands on, once, and „Sve sezone” is served both, with the act that cancelled the first
	 * and its reason and note.
	 */
	@Test
	void aSeasonPaidAgainAfterACancellationIsHeldOnceOnThePaymentItStandsOn() throws Exception {
		long renewal = ids.get("renewal");
		long act = db.sql("insert into membership_change (competitor_id, season, action, basis_before, reason, note,"
						+ " decided_by_name, decided_at) values (?, 2027, 'cancelled', 'payment', 'recordingError',"
						+ " 'uplata tudja', 'Mira Clanovic', timestamptz '2027-11-03 09:00:00+00') returning id")
				.param(renewal).query(Long.class).single();
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state,"
						+ " recorded_at, recorded_by_name, received, cancelled_by_change) values (?, 2027,"
						+ " (select id from price_row order by sort_order limit 1), 30.00, 'EUR', 3.00, 'ips', 'cancelled',"
						+ " timestamptz '2027-11-01 09:00:00+00', 'Kasa Uplatic', 25.00, ?)")
				.params(renewal, act).update();

		JsonNode rade = row(rosterFor(THE_SUPERADMIN), "Rade Renic");

		assertThat(rade.path("memberships")).hasSize(1);
		assertThat(rade.path("memberships").get(0).path("paid").decimalValue())
				.as("the column read the cancelled payment of the season").isEqualByComparingTo("31.00");
		assertThat(rade.path("payments").toString()).isEqualTo("[{\"season\":2027,\"amount\":31.0,\"currency\":"
				+ "\"EUR\",\"recordedOn\":\"2026-10-20\",\"recordedBy\":\"Blagajnik Probni\",\"cancelled\":false},"
				+ "{\"season\":2027,\"amount\":25.0,\"currency\":\"EUR\",\"recordedOn\":\"2027-11-01\","
				+ "\"recordedBy\":\"Kasa Uplatic\",\"cancelled\":true}]");
		assertThat(rade.path("changes").toString()).isEqualTo("[{\"season\":2027,\"action\":\"cancelled\","
				+ "\"basisBefore\":\"payment\",\"reason\":\"recordingError\",\"note\":\"uplata tudja\","
				+ "\"decidedOn\":\"2027-11-03\",\"decidedBy\":\"Mira Clanovic\"}]");
		assertThat(row(rosterFor(OVER_THE_PROFILES), "Rade Renic").has("payments")).isFalse();
	}

	@Test
	void theMembershipsCarryWhatArrivedForAPaymentAndTheBasisOtherwise() throws Exception {
		JsonNode roster = rosterFor(THE_SUPERADMIN);
		JsonNode renewal = row(roster, "Rade Renic").path("memberships").get(0);
		JsonNode exempt = row(roster, "Nada Nalogic").path("memberships").get(0);

		assertThat(renewal.path("season").asInt() + " " + renewal.path("basis").asString() + " "
				+ renewal.path("paidCurrency").asString()).isEqualTo("2027 payment EUR");
		assertThat(renewal.path("paid").decimalValue()).as("what arrived, and not the price list's 30 with its fee")
				.isEqualByComparingTo("31.00");
		assertThat(exempt.path("basis").asString()).isEqualTo("feeExempt");
		assertThat(exempt.has("paid")).isFalse();
		assertThat(row(roster, "Rade Renic").path("referrals").asInt())
				.as("Petra, who held a season, and not Sara, who only came by the link").isEqualTo(1);
		assertThat(row(roster, "Sara Sveza").path("referrals").asInt()).isZero();
	}

	@Test
	void theCategoryIsServedForEverySeasonFromTheFirstToTheOneOnSale() throws Exception {
		assertThat(StreamSupport.stream(row(rosterFor(THE_SUPERADMIN), "Sara Sveza").path("categories").spliterator(),
				false).map(one -> one.path("season").asInt()).toList()).containsExactly(2027, 2028);
	}

	@Test
	void theTelephoneIsServedAsWrittenAndOnlyDeletableRegistrationsSayTheyMayBeDeleted() throws Exception {
		JsonNode roster = rosterFor(OVER_THE_MEMBERS);

		assertThat(row(roster, "Sara Sveza").path("phone").asString()).isEqualTo("0641234567");
		assertThat(row(roster, "Rade Renic").path("viber").asBoolean()).isTrue();
		assertThat(row(roster, "Sara Sveza").path("mayBeDeleted").asBoolean()).isTrue();
		assertThat(row(roster, "Rade Renic").path("mayBeDeleted").asBoolean()).isFalse();
		assertThat(row(roster, "Uros Uzalud").path("emailConfirmed").asBoolean()).isFalse();
	}

	/**
	 * THE MONEY OF EVERY ROW IS HIS OWN: the currency of his country, the price and what he sends for the season on sale,
	 * and the whole of his book in that currency. Moved here from the two lists of the old screens when they went (phase
	 * 5d, PDL P7), because the book of a whole list ({@code BalanceBook.forEveryOneOf}), the price list and the currency
	 * of a country are read for this list too, and those two lists were the only cases that read them for a list.
	 *
	 * <p><b>One member per way of being wrong, and each of them alone in his state.</b> Olga lives abroad and her book
	 * is a net: thirty credited and thirty spent on her season, so a sum of what she earned answers thirty. Sara has no
	 * line at all, so a book filled in with anything but nought for whoever has no line says so. Lina lives in Serbia and
	 * her one line is in euro, a money no longer hers (a member who moved keeps his old lines, V38): with one group there
	 * is no order of {@code group by} for the answer to depend on, so a reading that does not pick her own money answers
	 * ten. And the price is read for both currencies, because the fee is charged on the euro side alone: a route that
	 * never added it is caught by Olga, one that always did by Lina.
	 *
	 * <p><b>And the country arrives by both of its roads (V7)</b>: Lina typed her town and named Serbia beside it, Nada
	 * lives in a Serbian town of the codebook. A reading of one road alone bills the other in euro.
	 */
	@Test
	void theMoneyOfEachRowIsInHisOwnCurrencyAndHisBookIsTheWholeOfItInThatCurrency() throws Exception {
		long lina = competitor("000008", "Lina", "Dinarska", "F", "", null, false);
		db.sql("update competitor set place_id = null, city = 'Subotica',"
				+ " country_id = (select id from country where code = 'RS') where id = ?").param(lina).update();
		db.sql("update competitor set place_id = (select id from place where country_id ="
				+ " (select id from country where code = 'RS') order by rank limit 1) where id = ?")
				.param(ids.get("noAccount")).update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, 10.00, 'EUR', 'overpayment', 2027,"
						+ " timestamptz '2026-10-19 10:00:00+00', 'Blagajnik Probni')")
				.param(lina).update();

		JsonNode roster = rosterFor(OVER_THE_PAYMENTS);

		/* 26.11.2027: 2028 is on sale at the row „early” (`PaymentOutsideTheWindowTest` walks the edges of the rows). */
		java.math.BigDecimal euro = priceOf("early", "eur");
		java.math.BigDecimal dinars = priceOf("early", "rsd");
		java.math.BigDecimal fee = priceOf("processing", "eur");

		assertThat(fee.signum()).as("with no fee the euro row cannot tell the price from what he sends").isPositive();
		assertThat(money(row(roster, "Olga Ostala"))).isEqualTo(List.of("EUR", euro, euro.add(fee), "0.00"));
		assertThat(money(row(roster, "Sara Sveza"))).isEqualTo(List.of("EUR", euro, euro.add(fee), "0.00"));
		assertThat(money(row(roster, "Lina Dinarska"))).isEqualTo(List.of("RSD", dinars, dinars, "0.00"));
		assertThat(money(row(roster, "Nada Nalogic"))).isEqualTo(List.of("RSD", dinars, dinars, "0.00"));
	}

	/** The currency, the price, what he sends, and his balance, in that order; amounts compared by value. */
	private static List<Object> money(JsonNode row) {
		return List.of(row.path("currency").asString(), row.path("price").decimalValue().stripTrailingZeros(),
				row.path("expected").decimalValue().stripTrailingZeros(),
				row.path("balance").decimalValue().setScale(2).toPlainString());
	}

	private java.math.BigDecimal priceOf(String key, String column) {
		return db.sql("select " + column + " from price_row where key = ?").param(key)
				.query(java.math.BigDecimal.class).single().stripTrailingZeros();
	}

	private static Set<String> union(Set<String> one, Set<String> other) {
		Set<String> both = new java.util.HashSet<>(one);
		both.addAll(other);
		return both;
	}

	/**
	 * A MAN WITH A NUMBER AND NO SEASON (his only one undone) has been a member, so he does not come into the work list
	 * as a new registration, however old his account is.
	 */
	@Test
	void aNumberWithNoSeasonIsNotANewRegistration() throws Exception {
		long undone = competitor("000009", "Bivsi", "Clan", "M", "", null, false);
		account("bivsi@primer.rs", undone, "2027-11-01 09:00:00+00", true, true);

		JsonNode his = row(rosterFor(THE_SUPERADMIN), "Bivsi Clan");

		assertThat(his.path("tasks")).isEmpty();
	}

	private long competitor(String number, String first, String last, String gender, String bio, String phone,
			boolean photo) {
		Long photoId = photo ? db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/jpeg', 1000, ?, 0.5, 0.5, 0.5) returning id")
				.param(String.format("%064x", System.nanoTime())).query(Long.class).single() : null;

		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at, phone, viber_community_at, photo_id)"
						+ " values (?, ?, ?, ?, date '1990-05-05', (select id from place where rank = 1), 2027,"
						+ " substr(md5(random()::text), 1, 16), ?, false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00', ?, case when ? then timestamptz"
						+ " '2026-11-20 10:00:00+00' end, ?) returning id")
				.params(number, first, last, gender, bio, phone, phone != null && number != null, photoId)
				.query(Long.class).single();
	}

	private long account(String email, long competitor, String created, boolean confirmed, boolean password) {
		return db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, created_at,"
						+ " email_confirmed_at, password_hash)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = 'competitor'), ?,"
						+ " ?::timestamptz, case when ? then timestamptz '2026-12-01 10:00:00+00' end,"
						+ " case when ? then '{bcrypt}probni' end) returning id")
				.params(email, competitor, created, confirmed, password).query(Long.class).single();
	}

	private void link(long account, String expires) {
		db.sql("insert into email_verification_token (account_id, token_hash, expires_at) values (?, ?, ?::timestamptz)")
				.params(account, SecretToken.fresh().hash(), expires).update();
	}

	private void waits(long competitor, boolean picture, String raised) {
		Long photoId = picture ? db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y,"
						+ " crop_diameter) values ('image/jpeg', 1000, ?, 0.5, 0.5, 0.5) returning id")
				.param(String.format("%064x", System.nanoTime() + 7)).query(Long.class).single() : null;

		db.sql("insert into verification (queue, competitor_id, subject, body, photo_id, raised_at, state)"
						+ " values ('profiles', ?, 'Profil', ?, ?, ?::timestamptz, 'waiting')")
				.params(competitor, picture ? "" : "novi opis", photoId, raised).update();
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

		sessions.put(email, ASessionOfACase.openFor(db, email, clock.instant()));
	}

	private MockHttpServletRequestBuilder asking(String email) {
		return get("/api/roster").cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()));
	}

	private JsonNode rosterFor(String email) throws Exception {
		var response = http.perform(asking(email)).andReturn().getResponse();

		assertThat(response.getStatus()).as("asked by %s", email).isEqualTo(200);

		return new ObjectMapper().readTree(response.getContentAsString(StandardCharsets.UTF_8));
	}

	private static List<String> names(JsonNode roster) {
		return StreamSupport.stream(roster.path("competitors").spliterator(), false)
				.map(one -> one.path("firstName").asString() + " " + one.path("lastName").asString()).toList();
	}

	private static JsonNode row(JsonNode roster, String name) {
		return StreamSupport.stream(roster.path("competitors").spliterator(), false)
				.filter(one -> (one.path("firstName").asString() + " " + one.path("lastName").asString()).equals(name))
				.findFirst().orElseThrow(() -> new AssertionError("no " + name + " on the list"));
	}

	private static Map<String, List<String>> tasks(JsonNode roster) {
		Map<String, List<String>> tasks = new LinkedHashMap<>();

		for (JsonNode one : roster.path("competitors")) {
			List<String> his = StreamSupport.stream(one.path("tasks").spliterator(), false)
					.map(task -> task.path("kind").asString() + " " + task.path("since").asString()).toList();

			if (!his.isEmpty()) {
				tasks.put(one.path("firstName").asString() + " " + one.path("lastName").asString(), his);
			}
		}

		return tasks;
	}

	static final class AClockTheCaseMoves extends Clock {

		private Instant now;

		private AClockTheCaseMoves(Instant now) {
			this.now = now;
		}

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
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves(TODAY);
		}
	}
}
