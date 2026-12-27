package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.statement.ASyntheticStatement;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

/**
 * TAKING A BANK STATEMENT, END TO END: that nothing books itself, what is reliable, what waits for a person and
 * why, whom a waiting line is suggested for, and that nothing is booked twice.
 *
 * <p>The decisions: „Uvoz izvoda ne knjiži ništa sam. Sve stavke idu u predlog; pouzdano uparene se potvrđuju jednim
 * klikom („Potvrdi sve pouzdane (N)”)." (owner, 19.12.2026), over what booked by itself until then and is reliable
 * now (24.10.2026, „Kad poziv na broj imenuje člana i sezonu (YYYYNNNNNN) i iznos je tačno očekivani"; 26.11.2026,
 * the payer's name being one member); „Ime unutar teksta uplatioca daje predlog, nikad knjiženje"; „Server pamti
 * broj izvoda i stavke (da se isti izvod ne knjiži dvaput)". And what a person does with a line: the group
 * confirmation, the unbinding, the credit of an exempt member (owner, 19.12.2026 and 20.12.2026).
 *
 * <p><b>The clock is {@code PaymentApiTest}'s</b>, 20 October 2027: the season being paid for is 2028,
 * and a member in Serbia born in 1990 is expected to send 4.200 dinars. So a reference of the season is
 * {@code 2028NNNNNN}, and 2027 is another season.
 *
 * <p><b>THE SETUP KEEPS EVERY SECOND SOURCE OF A VALUE APART:</b> every statement carries at least two
 * payments for two members with two amounts, two references and two payers, so an amount, a member or a
 * reference read off the other line books the wrong man or nobody, and the case says which.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class StatementApiTest {

	/** {@code paymentRecorded.subject} of {@code notices/membership.properties}, as a member reads it. */
	private static final String THE_PAYMENT_SUBJECT = "Evidentirana je tvoja uplata članarine";

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final int SEASON = 2028;

	private static final String MODERATOR = "blagajnik-izvod@primer.rs";

	private static final String NO_RIGHTS_MODERATOR = "bez-prava-izvod@primer.rs";

	private static final String EXPECTED = "4200.00";

	private static final String A_TOWN_IN_SERBIA =
			"(select id from place where country_id = (select id from country where code = 'RS')"
					+ " order by rank limit 1)";

	private static final String A_TOWN_ABROAD = "(select id from place where rank = 1)";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@Autowired
	private ObjectMapper mapper;

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock theTwentiethOfOctober() {
			return Clock.fixed(NOW, java.time.ZoneOffset.UTC);
		}
	}

	private String moderatorCookie;

	private String noRightsCookie;

	private int issued;

	private int orders;

	@BeforeEach
	void aModeratorWhoMayWorkThePaymentsQueue() {
		moderatorCookie = account(MODERATOR, "moderator", "Blagajnik", "Izvoda");
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:members')")
				.param(MODERATOR).update();

		noRightsCookie = account(NO_RIGHTS_MODERATOR, "moderator", "Bez", "Prava");
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:events')")
				.param(NO_RIGHTS_MODERATOR).update();
	}

	/* ------------------------------------------------------------------------------------
	   NOTHING BOOKS ITSELF, AND WHAT DID IS RELIABLE
	   ------------------------------------------------------------------------------------ */

	/**
	 * A REFERENCE OF THIS SEASON AND EXACTLY THE EXPECTED AMOUNT BOOKS NOTHING AT THE TAKING AND IS RELIABLE
	 * (owner, 19.12.2026), and „Potvrdi sve pouzdane" books it as the payments screen would: one payment of the
	 * member the reference names, {@code ips}, the reference on it, what arrived as what arrived, recorded by whoever
	 * confirmed it, and his membership.
	 *
	 * <p>The second payment on the statement names another member and sends another amount, so a booking
	 * that took the amount or the member off the wrong line is a booking of the wrong man.
	 */
	@Test
	void aReferenceOfThisSeasonAndTheExpectedAmountIsReliableAndBookedOnlyWhenConfirmed() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long janko = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(1)
				.credit("JANKO JANKOVIĆ, ULICA 2, BEOGRAD", "4100.00", "2028000031", order())
				.credit("MARKO MARKOVIĆ, ULICA 1, BEOGRAD", EXPECTED, "2028000027", order())
				.fee("19.50", order()));

		assertThat(states(taken)).containsExactly("waiting", "waiting");
		assertThat(field(taken, "waitsBecause")).containsExactly("notTheExpectedAmount", "reliable");
		assertThat(candidates(taken, 1)).containsExactly(marko);
		assertThat(paymentCount()).as("the taking booked a line by itself").isZero();

		assertThat(confirmedReliable(lineId(taken, 1))).containsExactly("booked");

		assertThat(db.sql("select competitor_id || '|' || season || '|' || reference || '|' || method || '|'"
						+ " || received || '|' || recorded_by_name from payment")
				.query(String.class).list())
				.containsExactly(marko + "|2028|2028000027|ips|4200.00|Blagajnik Izvoda");
		assertThat(db.sql("select competitor_id || '|' || season || '|' || basis from membership")
				.query(String.class).list())
				.containsExactly(marko + "|2028|payment");
		assertThat(db.sql("select count(*) from payment where competitor_id = ?").param(janko)
				.query(Long.class).single()).isZero();
		assertThat(told()).as("a line confirmed from a statement tells its member, and nobody else")
				.containsExactly(marko + " " + THE_PAYMENT_SUBJECT);
		assertThat(db.sql("select body from message where to_id = ?").param(marko).query(String.class).single())
				.as("the message names another season than the one the line paid for")
				.startsWith("Za sezonu 2028 evidentirana je tvoja uplata članarine.");

		/* AND THE LINE NAMES THE PAYMENT IT BOOKED, which is what keeps it booked on every later look. */
		assertThat(db.sql("select l.payment_id = p.id from bank_statement_line l, payment p"
						+ " where l.order_number = ?")
				.param(orderOf(taken, 1)).query(Boolean.class).single()).isTrue();
	}

	/**
	 * LESS, MORE, A REFERENCE OF ANOTHER SEASON, A REFERENCE THAT NAMES NOBODY, AND A MEMBER WHO PAYS IN
	 * EURO: each waits, each with its own reason, and nothing is booked. The member the reference names is
	 * still suggested, whatever season it names. A line whose reference and payer name nobody is „Verovatno nije
	 * članarina" (owner, 20.12.2026, phase 3 (e)).
	 */
	@Test
	void everythingElseWaitsForAPersonWithItsReason() throws Exception {
		long less = competitor("000041", "Manje", "Placa", A_TOWN_IN_SERBIA);
		long more = competitor("000042", "Vise", "Placa", A_TOWN_IN_SERBIA);
		long earlier = competitor("000043", "Ranija", "Sezona", A_TOWN_IN_SERBIA);
		long abroad = competitor("000044", "Iz", "Inostranstva", A_TOWN_ABROAD);

		JsonNode taken = taken(statement(2)
				.credit("MANJE PLACA", "4199.00", "2028000041", order())
				.credit("VISE PLACA", "4201.00", "2028000042", order())
				.credit("RANIJA SEZONA", EXPECTED, "2027000043", order())
				.credit("NEPOZNAT BROJ", EXPECTED, "2028999999", order())
				.credit("IZ INOSTRANSTVA", EXPECTED, "2028000044", order())
				.credit("KRATAK BROJ", EXPECTED, "202800004", order()));

		assertThat(states(taken)).containsOnly("waiting");
		assertThat(field(taken, "waitsBecause")).containsExactly("notTheExpectedAmount", "notTheExpectedAmount",
				"anotherSeason", "nobodyNamed", "notInDinars", "nobodyNamed");
		assertThat(firstCandidates(taken)).containsExactly(less, more, earlier, null, abroad, null);
		assertThat(db.sql("select count(*) from payment").query(Long.class).single()).isZero();
		assertThat(db.sql("select count(*) from membership").query(Long.class).single()).isZero();
	}

	/**
	 * A REFERENCE THAT NAMES A MEMBER IS SUGGESTED BEFORE THE PAYER'S NAME, and the payer's name is not
	 * asked at all while the reference names somebody.
	 *
	 * <p>In every other case the payer of a line with a reference is the very member the reference names, so
	 * the two ways of finding the member gave one answer and a suggestion that ignored the reference went
	 * unseen. Here the reference names {@code 000045} and the payer's name is {@code 000046}'s: the first is
	 * the suggestion, the second is not among them (the amount is not the expected one, so the line waits).
	 */
	@Test
	void aReferenceThatNamesAMemberIsSuggestedAndTheNameOfThePayerIsNotAsked() throws Exception {
		long named = competitor("000045", "Poziv", "Brojem", A_TOWN_IN_SERBIA);
		long byName = competitor("000046", "Placa", "Imenom", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(2).credit("PLACA IMENOM", "4199.00", "2028000045", order()));

		assertThat(field(taken, "waitsBecause")).containsExactly("notTheExpectedAmount");
		assertThat(candidates(taken, 0))
				.as("the member the reference names was not suggested, or the payer's name was asked too")
				.containsExactly(named)
				.doesNotContain(byName);
	}

	/**
	 * A PARENT PAYS FOR HIS CHILD, with the child's number where the bank prints the receiver's one, „Poziv na
	 * br.(odobrenja):", and his own number where it prints the payer's. The line is the child's. Measured
	 * 27.12.2026: with that label unread the line was reliable for the parent, by his name.
	 */
	@Test
	void theReceiversNumberNamesTheChildAndTheParentWhoPaidIsNotAsked() throws Exception {
		long parent = competitor("000047", "Roditelj", "Placa", A_TOWN_IN_SERBIA);
		long child = competitor("000048", "Dete", "Placa", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(4)
				.credit("RODITELJ PLACA, ULICA 1", EXPECTED, null, order())
				.numbers("97 - 2028000048", "97 - 2028000047"));

		assertThat(field(taken, "waitsBecause")).containsExactly("reliable");
		assertThat(candidates(taken, 0)).containsExactly(child).doesNotContain(parent);
		assertThat(confirmedReliable(lineId(taken, 0))).containsExactly("booked");
		assertThat(db.sql("select competitor_id || '|' || reference from payment").query(String.class).list())
				.containsExactly(child + "|2028000048");
	}

	/**
	 * THE NUMBER OF THE PORTAL'S QR CODE, its first two digits printed as a model: „20 - 28000047". It names the
	 * member, who pays for himself on one line and for his child on the other.
	 */
	@Test
	void aNumberPrintedWithItsFirstTwoDigitsAsAModelNamesTheMemberAndTheChild() throws Exception {
		long parent = competitor("000047", "Roditelj", "Placa", A_TOWN_IN_SERBIA);
		long child = competitor("000048", "Dete", "Placa", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(4)
				.credit("RODITELJ PLACA, ULICA 1", EXPECTED, null, order())
				.numbers("20 - 28000048", null)
				.credit("RODITELJ PLACA, ULICA 1", EXPECTED, null, order())
				.numbers("20 - 28000047", null));

		assertThat(field(taken, "waitsBecause")).containsExactly("reliable", "reliable");
		assertThat(candidates(taken, 0)).containsExactly(child);
		assertThat(candidates(taken, 1)).containsExactly(parent);
		assertThat(confirmedReliable(lineId(taken, 0), lineId(taken, 1))).containsExactly("booked", "booked");
		assertThat(db.sql("select competitor_id || '|' || reference from payment").query(String.class).list())
				.containsExactlyInAnyOrder(child + "|2028000048", parent + "|2028000047");
	}

	/* ------------------------------------------------------------------------------------
	   A PAYMENT WITHOUT A REFERENCE
	   ------------------------------------------------------------------------------------ */

	/**
	 * THE ONE MEMBER OF THE PAYER'S NAME IS RELIABLE (owner, 26.11.2026, and since 19.12.2026 „ni po imenu se ne
	 * knjiži samo, nego ulazi u „Potvrdi pouzdane""): „kad imenu i prezimenu uplatioca odgovara tačno jedan član, iznos
	 * je tačno onaj koji se od njega očekuje, a član za tu sezonu još nije aktivan." In either order of the two names
	 * and whether or not his bank kept the Serbian letters (owner, 27.11.2026), as the suggestion compared them.
	 *
	 * <p>Booked when confirmed as a reference books: {@code ips}, what arrived, by whoever confirmed it, and with no
	 * reference, because none arrived. Djordje held 2027 and not 2028, so a season ago is not „already
	 * active" for the season the line is taken for.
	 *
	 * <p><b>The other sources kept apart:</b> Aca Aleksić is first in every list of members (the lowest id,
	 * the first last name) and named by no line, so a booking to the first member instead of the member of
	 * the name books him; every line is another member, so a booking off the wrong line books the wrong man.
	 */
	@Test
	void aPaymentWithoutAReferenceIsReliableForTheOneMemberOfThePayersName() throws Exception {
		long decoy = competitor("000001", "Aca", "Aleksić", A_TOWN_IN_SERBIA);
		long valentina = competitor("000043", "Valentina", "Suslov", A_TOWN_IN_SERBIA);
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		long djordje = competitor("000005", "Đorđe", "Čolić", A_TOWN_IN_SERBIA);
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values (?, ?, 'feeExempt', 'Probni Odbor', timestamptz '2026-10-01 10:00:00+00')")
				.params(djordje, SEASON - 1).update();

		ASyntheticStatement statement = statement(3)
				.credit("Valentina Suslov, - -", EXPECTED, null, order())
				.credit("KUNIC DUSKO, KRALJA PETRA 1, BEOGRAD", EXPECTED, null, order())
				.credit("ČOLIĆ ĐORĐE", EXPECTED, null, order());
		JsonNode taken = taken(statement);

		assertThat(states(taken)).containsOnly("waiting");
		assertThat(field(taken, "waitsBecause")).containsOnly("reliable");
		assertThat(firstCandidates(taken)).containsExactly(valentina, dusko, djordje);
		assertThat(paymentCount()).isZero();

		assertThat(confirmedReliable(lineId(taken, 0), lineId(taken, 1), lineId(taken, 2)))
				.containsExactly("booked", "booked", "booked");
		assertThat(states(taken(statement))).containsOnly("booked");
		assertThat(db.sql("select competitor_id || '|' || season || '|' || coalesce(reference, '-') || '|' || method"
						+ " || '|' || received || '|' || recorded_by_name from payment order by competitor_id")
				.query(String.class).list())
				.containsExactlyInAnyOrder(valentina + "|2028|-|ips|4200.00|Blagajnik Izvoda",
						dusko + "|2028|-|ips|4200.00|Blagajnik Izvoda",
						djordje + "|2028|-|ips|4200.00|Blagajnik Izvoda");
		assertThat(db.sql("select count(*) from membership where competitor_id = ?").param(decoy)
				.query(Long.class).single()).isZero();

		/* AND TAKEN AGAIN IT BOOKS NOTHING MORE („da se isti izvod ne knjiži dvaput"). */
		taken(statement);
		assertThat(paymentCount()).isEqualTo(3);
	}

	/**
	 * WHAT THE NAME DOES NOT BOOK IS A SUGGESTION, and waits with the sentence that is true of it, „Uplata
	 * nema poziv na broj." (coordinator, 27.11.2026). Every line here sends exactly the expected amount to
	 * a member who is not active, so only the name keeps it from being booked:
	 * <ul>
	 * <li>two members of the name: „Sve ostalo (dva ili više imenjaka, drugi iznos) ostaje predlog na
	 * potvrdi" (owner, 26.11.2026), and both are suggested;
	 * <li>a payer who is no member's name suggests nobody;
	 * <li>a registration with no member number yet (owner, 27.11.2026): „Prijavljen koji još nema članski
	 * broj se po imenu ne knjiži sam; njegova uplata ostaje predlog sa „Potvrdi"", and since 20.12.2026 (phase 3
	 * (b)) it is for a person, with a word of its own;
	 * <li>the name only inside the payer's text, the post office's own line of statement 10 (owner,
	 * 26.11.2026): „Ime unutar teksta uplatioca daje predlog, nikad knjiženje";
	 * <li>the whole name of one member and another member's name inside the rest of the text, because „adresa
	 * ume da nosi tuđe ime" (owner, 26.11.2026): the agent's reasoning, accepted by the coordinator on
	 * 27.11.2026. The member of the whole name is suggested first.
	 * </ul>
	 */
	@Test
	void whatThePayersNameDoesNotBookWaitsAsASuggestion() throws Exception {
		long ana = competitor("000006", "Ana", "Anić", A_TOWN_IN_SERBIA);
		long anotherAna = competitor("000007", "Ana", "Anić", A_TOWN_IN_SERBIA);
		competitor("000008", "Nikola", "Nikolić", A_TOWN_IN_SERBIA);
		long mila = competitor(null, "Mila", "Milić", A_TOWN_IN_SERBIA);
		long branko = competitor("000012", "Branko", "Milević", A_TOWN_IN_SERBIA);
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long petar = competitor("000028", "Petar", "Petrović", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(3)
				.credit("ANA ANIĆ, ULICA 3", EXPECTED, null, order())
				.credit("SUPRUGA NIKOLIĆ, ULICA 4", EXPECTED, null, order())
				.credit("MILA MILIC", EXPECTED, null, order())
				.credit("POSTA ZA MILEVIC BRANKO STEVANA OPACICA 30 BEOGRAD", EXPECTED, null, order())
				.credit("MARKO MARKOVIC, KOD PETAR PETROVIC, BEOGRAD", EXPECTED, null, order()));

		assertThat(states(taken)).containsOnly("waiting");
		assertThat(field(taken, "waitsBecause")).containsExactly("noReference", "nobodyNamed", "noNumber",
				"noReference", "noReference");
		assertThat(candidates(taken, 0)).containsExactlyInAnyOrder(ana, anotherAna);
		assertThat(candidates(taken, 1)).isEmpty();
		assertThat(candidates(taken, 2)).containsExactly(mila);
		assertThat(candidates(taken, 3)).containsExactly(branko);
		assertThat(candidates(taken, 4)).containsExactly(marko, petar);
		assertThat(paymentCount()).isZero();
	}

	/**
	 * THE PURPOSE OF A PAYMENT IS NOT A PLACE WHERE A NAME IS LOOKED FOR (PDL, 27.11.2026, measured on
	 * production: „(u bilo kom redu)" means in any order of the words, inside the payer's field). The payer
	 * here is the whole name of one member and the purpose names another member, so a name read out of the
	 * purpose too would make the line „a second name in it" and leave it waiting.
	 *
	 * <p>The other line pays under a name that is nobody's and writes a member's name only in the purpose,
	 * so it names nobody. Every line is another member, so a line read off the wrong line names the wrong man.
	 */
	@Test
	void aNameInThePurposeOfAPaymentNeitherStopsALineBeingReliableNorMakesOne() throws Exception {
		long valentina = competitor("000043", "Valentina", "Suslov", A_TOWN_IN_SERBIA);
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long petar = competitor("000028", "Petar", "Petrović", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(3)
				.credit("Valentina Suslov", EXPECTED, null, order(), "Clanarina za Marko Markovic")
				.credit("DONATOR", EXPECTED, null, order(), "Clanarina za Petar Petrovic"));

		assertThat(field(taken, "waitsBecause")).containsExactly("reliable", "nobodyNamed");
		assertThat(candidates(taken, 0)).containsExactly(valentina).doesNotContain(marko);
		assertThat(candidates(taken, 1)).isEmpty();
		assertThat(candidates(taken, 1)).doesNotContain(petar);
	}

	/**
	 * THE SAME FOR A LINE THAT WAITS: the payer is the whole name of one member, the amount is not the
	 * expected one, and another member's name stands in the purpose. The suggestion is the member of the
	 * name and nobody else.
	 */
	@Test
	void aNameInThePurposeIsNotSuggestedBesideTheMemberOfThePayersName() throws Exception {
		long nikola = competitor("000008", "Nikola", "Nikolić", A_TOWN_IN_SERBIA);
		competitor("000028", "Petar", "Petrović", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(3)
				.credit("NIKOLA NIKOLIĆ", "10.00", null, order(), "Clanarina za Petar Petrovic")
				.credit("DONATOR", "10.00", null, order(), "Clanarina za Petar Petrovic"));

		assertThat(states(taken)).containsOnly("waiting");
		assertThat(candidates(taken, 0)).containsExactly(nikola);
		assertThat(candidates(taken, 1)).isEmpty();
	}

	/**
	 * ONE MEMBER OF THE NAME, AND STILL NOT BOOKED, each for the reason a reference would give: an amount
	 * that is not the expected one (less, more, and paras), a member who pays in euro, and a payment with a
	 * reference, which is never booked by the name whatever the reference is (owner, 24.10.2026: „Sve
	 * ostalo (manji ili veći iznos, nepoznat broj) ide na ručnu potvrdu"). The last three lines are each
	 * the whole name of one member who could be booked, with exactly the expected amount.
	 */
	@Test
	void theOneMemberOfTheNameIsNotBookedOnAnyOtherAmountOrWithAReference() throws Exception {
		competitor("000041", "Manje", "Placa", A_TOWN_IN_SERBIA);
		competitor("000042", "Vise", "Placa", A_TOWN_IN_SERBIA);
		competitor("000045", "Sa", "Parama", A_TOWN_IN_SERBIA);
		competitor("000044", "Iz", "Inostranstva", A_TOWN_ABROAD);
		competitor("000046", "Nepoznat", "Broj", A_TOWN_IN_SERBIA);
		competitor("000047", "Ranija", "Sezona", A_TOWN_IN_SERBIA);
		competitor("000048", "Kratak", "Broj", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(4)
				.credit("MANJE PLACA", "4199.00", null, order())
				.credit("VISE PLACA", "4201.00", null, order())
				.credit("SA PARAMA", "4200.50", null, order())
				.credit("IZ INOSTRANSTVA", EXPECTED, null, order())
				.credit("NEPOZNAT BROJ", EXPECTED, "2028999999", order())
				.credit("RANIJA SEZONA", EXPECTED, "2027000047", order())
				.credit("KRATAK BROJ", EXPECTED, "202800004", order()));

		assertThat(field(taken, "waitsBecause")).containsExactly("notTheExpectedAmount", "notTheExpectedAmount",
				"notTheExpectedAmount", "notInDinars", "unknownReference", "anotherSeason", "unknownReference");
		assertThat(paymentCount()).isZero();
	}

	/**
	 * ONE MEMBER ON TWO LINES OF ONE SEASON, BESIDE A RELIABLE REFERENCE OF ANOTHER MEMBER: „Dve različite stavke
	 * izvoda za istog takmičara i istu sezonu idu obe na ručnu proveru i ne ulaze u „Potvrdi sve pouzdane”" (owner,
	 * 20.12.2026, R4, 2). Each of his lines alone would be reliable; Janko's stays reliable, so the word is about
	 * the man and not about the statement.
	 */
	@Test
	void oneMemberOnTwoLinesOfOneSeasonSendsBothToAPersonBesideAReliableReference() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long janko = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(5)
				.credit("MARKO MARKOVIĆ", EXPECTED, null, order())
				.credit("JANKO JANKOVIĆ, ULICA 2", EXPECTED, "2028000031", order())
				.credit("MARKOVIĆ MARKO", EXPECTED, null, order()));

		assertThat(states(taken)).containsOnly("waiting");
		assertThat(field(taken, "waitsBecause")).containsExactly("twoLines", "reliable", "twoLines");
		assertThat(firstCandidates(taken)).containsExactly(marko, janko, marko);
		assertThat(paymentCount()).isZero();
	}

	/**
	 * A MEMBER FOUND ONLY INSIDE THE PAYER'S TEXT WHO IS ACTIVE ALREADY LEAVES THE LINE WAITING, and not
	 * „already recorded" (owner, 27.11.2026): „stavka čeka i nudi „Drugi član", a ne „Već evidentirano",
	 * jer adresa ume da nosi ime aktivnog člana dok je uplatio neko drugi." The same member as the whole
	 * name reads „already recorded", as it did before.
	 */
	@Test
	void aMemberActiveAlreadyAndFoundOnlyInsideTheTextLeavesTheLineWaiting() throws Exception {
		long branko = competitor("000012", "Branko", "Milević", A_TOWN_IN_SERBIA);
		bookedByHand(branko);

		JsonNode taken = taken(statement(6)
				.credit("POSTA ZA MILEVIC BRANKO STEVANA OPACICA 30 BEOGRAD", EXPECTED, null, order())
				.credit("MILEVIC BRANKO, STEVANA OPACICA 30", EXPECTED, null, order()));

		assertThat(states(taken)).containsExactly("waiting", "alreadyRecorded");
		assertThat(candidates(taken, 0)).containsExactly(branko);
		assertThat(states(waiting())).containsExactly("waiting", "alreadyRecorded");
		assertThat(paymentCount()).isEqualTo(1);
	}

	/**
	 * THE FIRST STATEMENT'S OWN CASE: Duško's payment was booked by hand before the statement was taken.
	 * The line is about him alone and he holds the season, so it reads „already recorded" and books
	 * nothing; and the same for a reference of his with the expected amount, which the booking answers as
	 * the harmless repeat it is.
	 *
	 * <p>And two namesakes of whom one holds the season are still a question, not an answer.
	 */
	@Test
	void aPaymentOfAMemberWhoAlreadyHoldsTheSeasonIsAlreadyRecordedAndBooksNothing() throws Exception {
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		long ana = competitor("000006", "Ana", "Anić", A_TOWN_IN_SERBIA);
		competitor("000007", "Ana", "Anić", A_TOWN_IN_SERBIA);
		bookedByHand(dusko);
		bookedByHand(ana);

		JsonNode taken = taken(statement(1)
				.credit("DUŠKO KUNIĆ, KRALJEVAČKIH ŽRTAVA 1, BEOGRAD", EXPECTED, null, order())
				.credit("DUŠKO KUNIĆ, KRALJEVAČKIH ŽRTAVA 1, BEOGRAD", EXPECTED, "2028000004", order())
				.credit("ANA ANIĆ", EXPECTED, null, order()));

		assertThat(states(taken)).containsExactly("alreadyRecorded", "alreadyRecorded", "waiting");
		assertThat(taken.get("lines").get(0).get("member").get("memberNumber").asString()).isEqualTo("000004");
		assertThat(db.sql("select count(*) from payment").query(Long.class).single()).isEqualTo(2);
		assertThat(db.sql("select count(*) from balance_entry").query(Long.class).single()).isZero();
	}

	/* ------------------------------------------------------------------------------------
	   NOT TWICE
	   ------------------------------------------------------------------------------------ */

	/**
	 * THE SAME STATEMENT TAKEN TWICE ADDS NOTHING THE SECOND TIME and is not refused: it answers the lines as they
	 * stand, the one confirmed meanwhile booked („Ponovni uvoz iste transakcije nije druga stavka", owner, 20.12.2026).
	 */
	@Test
	void theSameStatementTakenTwiceBooksNothingTheSecondTime() throws Exception {
		competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);

		ASyntheticStatement statement = statement(5)
				.credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order())
				.credit("NEKO DRUGI", "100.00", null, order());

		JsonNode first = taken(statement);

		assertThat(confirmedReliable(lineId(first, 0))).containsExactly("booked");

		JsonNode second = taken(statement);

		assertThat(states(second)).containsExactly("booked", "waiting");
		assertThat(db.sql("select count(*) from payment").query(Long.class).single()).isEqualTo(1);
		assertThat(db.sql("select count(*) from bank_statement").query(Long.class).single()).isEqualTo(1);
		assertThat(db.sql("select count(*) from bank_statement_line").query(Long.class).single()).isEqualTo(2);
	}

	/**
	 * ONE PAYMENT PRINTED ON TWO STATEMENTS IS ONE LINE: the second statement is kept, its new payment is
	 * read, and the one it shares with the first is neither a second line nor a second booking.
	 */
	@Test
	void onePaymentOnTwoStatementsIsOneLineAndOneBooking() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long janko = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);
		String shared = order();

		assertThat(confirmedReliable(lineId(taken(statement(6).credit("MARKO MARKOVIĆ", EXPECTED, "2028000027",
				shared)), 0))).containsExactly("booked");

		JsonNode second = taken(statement(7)
				.credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", shared)
				.credit("JANKO JANKOVIĆ", EXPECTED, "2028000031", order()));

		assertThat(states(second)).containsExactly("booked", "waiting");
		assertThat(confirmedReliable(lineId(second, 1))).containsExactly("booked");
		assertThat(db.sql("select competitor_id from payment order by competitor_id").query(Long.class).list())
				.containsExactly(marko, janko);
		assertThat(db.sql("select count(*) from bank_statement_line").query(Long.class).single()).isEqualTo(2);
		assertThat(db.sql("select count(*) from bank_statement").query(Long.class).single()).isEqualTo(2);
	}

	/** THE SEASON A LINE IS TAKEN FOR IS THE CLOCK'S, written on the line, never the reference's. */
	@Test
	void theSeasonOfALineIsTheOneBeingPaidForWhenItWasTaken() throws Exception {
		competitor("000043", "Ranija", "Sezona", A_TOWN_IN_SERBIA);

		taken(statement(8).credit("RANIJA SEZONA", EXPECTED, "2027000043", order()));

		assertThat(db.sql("select season from bank_statement_line").query(Integer.class).single())
				.isEqualTo(SEASON);
	}

	/* ------------------------------------------------------------------------------------
	   WHAT WAITS
	   ------------------------------------------------------------------------------------ */

	/**
	 * THE LINES THAT WAIT, OVER EVERY STATEMENT, OLDEST FIRST: not the booked one; the one already recorded
	 * stays, marked so, until it is set aside (owner, 26.10.2026); and a booked one whose payment has since
	 * been cancelled waits again, for a person: „Sezona u kojoj član ima samo storniranu uplatu: nova stavka ide na
	 * ručnu proveru" (owner, 20.12.2026, phase 3 (c)).
	 */
	@Test
	void theWaitingLinesAreEveryLineNotBookedAndTheAlreadyRecordedStayMarked() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);
		bookedByHand(dusko);

		taken(statement(10).dated("20.11.2027").credit("JANKO JANKOVIĆ", "10.00", null, order()));
		assertThat(confirmedReliable(lineId(taken(statement(9).dated("19.11.2027")
				.credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order())
				.credit("DUŠKO KUNIĆ", EXPECTED, null, order())
				.credit("NEKO TREĆI", "50.00", null, order())), 0))).containsExactly("booked");

		JsonNode first = waiting();

		assertThat(payers(first)).containsExactly("DUŠKO KUNIĆ", "NEKO TREĆI", "JANKO JANKOVIĆ");
		assertThat(states(first)).containsExactly("alreadyRecorded", "waiting", "waiting");
		assertThat(first.get(0).get("member").get("competitorId").asLong()).isEqualTo(dusko);

		/* „NIJE ČLANARINA" CLOSES IT, with who and when, and then it is gone. */
		assertThat(setAsideAs(first.get(0).get("id").asLong(), moderatorCookie).getStatus()).isEqualTo(204);
		assertThat(payers(waiting())).containsExactly("NEKO TREĆI", "JANKO JANKOVIĆ");

		/* AND A CANCELLED PAYMENT, as the member's box cancels one: the payment stays cancelled, the line waits. */
		MockHttpServletResponse cancelled = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.delete("/api/members/000027/membership").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"basis\": \"payment\", \"season\": " + SEASON
								+ ", \"reason\": \"paymentReversed\"}"))
				.andReturn().getResponse();

		assertThat(cancelled.getStatus()).as(cancelled.getContentAsString()).isEqualTo(200);

		JsonNode again = waiting();

		assertThat(payers(again)).containsExactly("MARKO MARKOVIĆ", "NEKO TREĆI", "JANKO JANKOVIĆ");
		assertThat(again.get(0).get("waitsBecause").asString()).isEqualTo("aCancelledPayment");
		assertThat(again.get(0).get("candidates").get(0).get("competitorId").asLong()).isEqualTo(marko);
	}

	/**
	 * THE LINES OF A STATEMENT ARE WRITTEN IN THE ORDER OF THEIR ORDER NUMBERS AND NOT OF THE FILE (PENDING, PR 843,
	 * 28.11.2026). {@code bank_statement_line_one_order_once} is one number for the whole table and the insert waits
	 * for an uncommitted line of another statement with the same number, so two statements that share two numbers
	 * and print them in opposite orders were a cycle (measured: {@code deadlock detected}, one upload answered 500).
	 * Taken in one order by every statement, the second waits for the first and finds its lines kept.
	 *
	 * <p>The order the rows were inserted in is the order of their keys, and the keys are what the case reads: the
	 * statement prints the numbers largest first, so the file's order and the order of the numbers are opposite, and
	 * each line keeps the position it was printed at.
	 */
	@Test
	void theLinesOfAStatementAreWrittenInTheOrderOfTheirOrderNumbersWhateverTheFilePrintsFirst() throws Exception {
		String first = String.format("59%014d (19%014d-1)", 9003, 9003);
		String second = String.format("59%014d (19%014d-1)", 9002, 9002);
		String third = String.format("59%014d (19%014d-1)", 9001, 9001);

		taken(statement(31).credit("PRVI PLATIOC", EXPECTED, null, first).credit("DRUGI PLATIOC", EXPECTED, null, second)
				.credit("TRECI PLATIOC", EXPECTED, null, third));

		assertThat(db.sql("select order_number from bank_statement_line order by id")
				.query(String.class).list())
				.as("the lines were written in the order the file printed them")
				.containsExactly(third, second, first);
		assertThat(db.sql("select position from bank_statement_line order by id").query(Integer.class).list())
				.as("a line lost the position it was printed at")
				.containsExactly(3, 2, 1);
	}

	/**
	 * TWO LINES OF ONE MAN ARE A COLLISION ONLY IN ONE SEASON, AND OVER EVERY STATEMENT: „Stavke za istu osobu u dve
	 * različite sezone nisu kolizija." (owner, 20.12.2026, R4, 2). His first line was taken for the season before
	 * (the season of a line is the clock's at the taking, so it is set as a taking of a year ago would have set it):
	 * it waits for a person because that season is not on sale any more („nikad ne ulazi u grupnu potvrdu", phase 3
	 * (d)), and the line of this season stays reliable. A second line of THIS season, on another statement, sends
	 * both of this season's lines to a person, and the earlier season's keeps its own word.
	 */
	@Test
	void twoLinesOfOneManCollideOnlyInOneSeasonAndOverEveryStatement() throws Exception {
		long member = competitor("000052", "Dvaput", "Stampan", A_TOWN_IN_SERBIA);

		long earlier = lineId(taken(statement(33).credit("DVAPUT STAMPAN", EXPECTED, null, order())), 0);
		db.sql("update bank_statement_line set season = ? where id = ?").params(SEASON - 1, earlier).update();

		JsonNode now = taken(statement(34).credit("STAMPAN DVAPUT", EXPECTED, null, order()));

		assertThat(field(now, "waitsBecause")).containsExactly("reliable");
		assertThat(states(waiting())).containsExactly("waiting", "waiting");
		assertThat(waiting().get(0).get("waitsBecause").asString()).isEqualTo("notTheSeasonOnSale");

		/* THE ANSWER TO THE TAKING ITSELF, which shows only the lines of this statement, still counts the line of the
		   earlier one: two lines are asked over every line that waits, not over the lines a request asks about. */
		assertThat(field(taken(statement(35).credit("DVAPUT STAMPAN, ULICA 5", EXPECTED, null, order())), "waitsBecause"))
				.containsExactly("twoLines");

		List<String> words = new ArrayList<>();
		waiting().forEach(line -> words.add(line.get("waitsBecause").asString()));

		assertThat(words).containsExactly("notTheSeasonOnSale", "twoLines", "twoLines");
		assertThat(db.sql("select count(*) from payment where competitor_id = ?").param(member)
				.query(Long.class).single()).isZero();
	}

	/** A STATEMENT WITH NOTHING BUT THE BANK'S CHARGES ON IT is taken, and has no payment to show. */
	@Test
	void aStatementOfChargesOnlyIsTakenAndHasNoLines() throws Exception {
		JsonNode taken = taken(statement(12).fee("19.50", order()));

		assertThat(taken.get("number").asInt()).isEqualTo(12);
		assertThat(taken.get("lines")).isEmpty();
		assertThat(db.sql("select count(*) from bank_statement").query(Long.class).single()).isEqualTo(1);
		assertThat(db.sql("select count(*) from bank_statement_line").query(Long.class).single()).isZero();
	}

	@Test
	void nothingWaitsBeforeAnyStatementIsTaken() throws Exception {
		assertThat(waiting()).isEmpty();
	}

	@Test
	void aWaitingLineSaysEverythingTheStatementPrinted() throws Exception {
		taken(statement(11).dated("19.11.2027").item(new ASyntheticStatement.Item(true,
				"PETAR PETROVIĆ, ULICA 9, NOVI SAD", "160-0000000000002-22", new BigDecimal("1234.00"), "189",
				List.of("Članarina", "za Petra"), "(97) 1234", "5900000000000777 (1900000000000777-1)")));

		JsonNode line = waiting().get(0);

		assertThat(line.get("payer").asString()).isEqualTo("PETAR PETROVIĆ, ULICA 9, NOVI SAD");
		assertThat(line.get("payerAccount").asString()).isEqualTo("160-0000000000002-22");
		assertThat(line.get("amount").decimalValue()).isEqualByComparingTo("1234.00");
		assertThat(line.get("currency").asString()).isEqualTo("RSD");
		assertThat(line.get("paymentCode").asString()).isEqualTo("189");
		assertThat(line.get("purpose").asString()).isEqualTo("Članarina za Petra");
		assertThat(line.get("reference").asString()).isEqualTo("1234");
		assertThat(line.get("statement").asInt()).isEqualTo(11);
		assertThat(line.get("dated").asString()).isEqualTo("2027-11-19");
		assertThat(line.get("season").asInt()).isEqualTo(SEASON);
		assertThat(line.get("waitsBecause").asString()).isEqualTo("nobodyNamed");
	}

	/* ------------------------------------------------------------------------------------
	   WHAT IS REFUSED
	   ------------------------------------------------------------------------------------ */

	@Test
	void aFileThatIsNotAStatementOfTheAccountIsRefusedAndNothingIsKept() throws Exception {
		assertThat(refusalOf(sent(new MockMultipartFile("statement", "izvod.pdf", "application/pdf",
				"nije PDF".getBytes(StandardCharsets.UTF_8)), moderatorCookie)))
				.isEqualTo("theFileIsNotAStatement");
		assertThat(refusalOf(sent(file(statement(1).ofTheAccount("105-0000000009999-11")
				.credit("NEKO", EXPECTED, null, order()).bytes()), moderatorCookie)))
				.isEqualTo("theStatementIsOfAnotherAccount");
		assertThat(refusalOf(sent(new MockMultipartFile("statement", "izvod.pdf", "application/pdf",
				new byte[0]), moderatorCookie)))
				.isEqualTo("theStatementIsMissing");
		assertThat(refusalOf(sent(new MockMultipartFile("drugo", "izvod.pdf", "application/pdf",
				statement(1).bytes()), moderatorCookie)))
				.isEqualTo("theStatementIsMissing");

		assertThat(db.sql("select count(*) from bank_statement").query(Long.class).single()).isZero();
	}

	/** THE BOUND IS ON THE BYTES, asked before they are read: one over it is refused, the bound itself is not. */
	@Test
	void aFileOverTwoMegabytesIsRefusedBeforeItIsRead() throws Exception {
		byte[] over = new byte[(int) com.btl.portal.domain.statement.AikStatement.AT_MOST_BYTES + 1];
		byte[] at = new byte[(int) com.btl.portal.domain.statement.AikStatement.AT_MOST_BYTES];

		assertThat(refusalOf(sent(file(over), moderatorCookie))).isEqualTo("theStatementIsTooLarge");
		assertThat(refusalOf(sent(file(at), moderatorCookie))).isEqualTo("theFileIsNotAStatement");
	}

	@Test
	void aModeratorWithoutTheTickIsAnsweredAsThoughTheAddressDidNotExist() throws Exception {
		assertThat(sent(file(statement(1).bytes()), noRightsCookie).getStatus()).isEqualTo(404);
		assertThat(http.perform(get("/api/statements/lines").cookie(new Cookie(SessionCookie.NAME, noRightsCookie)))
				.andReturn().getResponse().getStatus()).isEqualTo(404);
		assertThat(http.perform(multipart("/api/statements").file(file(statement(1).bytes())).with(csrf()))
				.andReturn().getResponse().getStatus()).isEqualTo(401);
		assertThat(http.perform(get("/api/statements/lines")).andReturn().getResponse().getStatus())
				.isEqualTo(401);
		assertThat(db.sql("select count(*) from bank_statement").query(Long.class).single()).isZero();
	}

	/* ------------------------------------------------------------------------------------
	   „POTVRDI": THE MEMBER'S ROW BOOKS THE LINE (owner, 25.10.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * THE ROW OPENED FROM A LINE BOOKS THAT LINE: the payment is the member's, of what the line says
	 * arrived, through the same booking as a payment typed by hand, and the line names it and waits no more.
	 * The other line on the statement, for another member and another amount, is untouched, so a booking
	 * written onto the wrong line shows on both.
	 */
	@Test
	void aRowOpenedFromALineBooksThatLineAndNoOther() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(20)
				.credit("JANKO JANKOVIĆ", "3900.00", null, order())
				.credit("MARKO MARKOVIĆ", "4100.00", null, order()));
		long janko = lineId(taken, 0);
		long markos = lineId(taken, 1);

		MockHttpServletResponse answer = booked(marko, "4100.00", markos);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(201);
		assertThat(db.sql("select l.id || ' ' || p.competitor_id || ' ' || p.received"
						+ " from bank_statement_line l join payment p on p.id = l.payment_id")
				.query(String.class).list())
				.containsExactly(markos + " " + marko + " 4100.00");
		assertThat(told()).containsExactly(marko + " " + THE_PAYMENT_SUBJECT);
		assertThat(payers(waiting())).containsExactly("JANKO JANKOVIĆ");
		assertThat(db.sql("select payment_id is null from bank_statement_line where id = ?").param(janko)
				.query(Boolean.class).single()).isTrue();
	}

	@Test
	void aLineThatIsSettledOrUnknownOrOfAnotherAmountBooksNothing() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long janko = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(21)
				.credit("MARKO MARKOVIĆ", "4100.00", null, order())
				.credit("NEKO TREĆI", "50.00", null, order()));
		long markos = lineId(taken, 0);
		long third = lineId(taken, 1);

		assertThat(refusalOf(booked(marko, "4200.00", markos), 400)).isEqualTo("theAmountIsNotTheStatementLines");
		assertThat(refusalOf(booked(marko, "4000.00", markos), 400))
				.as("less than the line says is as much another amount as more is")
				.isEqualTo("theAmountIsNotTheStatementLines");
		assertThat(refusalOf(booked(marko, "4100.00", 999999L), 400)).isEqualTo("theStatementLineIsNotKnown");
		assertThat(paymentCount()).isZero();

		assertThat(booked(marko, "4100.00", markos).getStatus()).isEqualTo(201);
		assertThat(refusalOf(booked(janko, "4100.00", markos), 409)).isEqualTo("theStatementLineIsSettled");

		assertThat(setAsideAs(third, moderatorCookie).getStatus()).isEqualTo(204);
		assertThat(refusalOf(booked(janko, "50.00", third), 409)).isEqualTo("theStatementLineIsSettled");

		assertThat(db.sql("select competitor_id from payment").query(Long.class).list()).containsExactly(marko);
	}

	/**
	 * A LINE OF A STATEMENT IS BOOKED BY THE RIGHT OVER THE MEMBERS, AND ITS REFUSALS DO NOT REACH ANYBODY ELSE (V138). A
	 * moderator over another section who names a line is told what somebody asking for an address that is not there
	 * is: the same 404 with an empty body whether the amount is wrong, right for a member who pays in euro, the line
	 * unknown or no line named at all, and nothing is written. The moderator over the members, sent the very same
	 * wrong amount, meets the sentence, so the refusal exists and only does not reach the other section.
	 */
	@Test
	void aLineIsBookedOnlyByTheRightOverTheMembersAndTellsNobodyElseAnythingAboutIt() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long abroad = competitor("000044", "Iz", "Inostranstva", A_TOWN_ABROAD);
		String overTheTeams = account("timovi-izvod@primer.rs", "moderator", "Mira", "Timovic");
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:teams')")
				.param("timovi-izvod@primer.rs").update();

		long markos = lineId(taken(statement(28).credit("MARKO MARKOVIĆ", "4100.00", null, order())), 0);

		for (MockHttpServletResponse refused : List.of(bookedAs(marko, "4200.00", markos, overTheTeams),
				bookedAs(marko, "4100.00", markos, overTheTeams), bookedAs(abroad, "4100.00", markos, overTheTeams),
				bookedAs(marko, "4100.00", 999999L, overTheTeams), bookedAs(marko, "4100.00", null, overTheTeams))) {
			assertThat(refused.getStatus()).isEqualTo(404);
			assertThat(refused.getContentAsString()).isEmpty();
		}

		assertThat(paymentCount()).isZero();
		assertThat(payers(waiting())).containsExactly("MARKO MARKOVIĆ");
		assertThat(refusalOf(bookedAs(marko, "4200.00", markos, moderatorCookie), 400))
				.isEqualTo("theAmountIsNotTheStatementLines");

		assertThat(bookedAs(marko, "4100.00", markos, moderatorCookie).getStatus()).isEqualTo(201);
		assertThat(db.sql("select competitor_id from payment").query(Long.class).list()).containsExactly(marko);
		assertThat(payers(waiting())).isEmpty();
	}

	/**
	 * A MEMBER WHO PAYS IN EURO IS NOT BOOKED FROM A LINE OF THE DINAR ACCOUNT: the dinars would be read as
	 * euro. And a member who does not exist is answered as the booking always answers him.
	 */
	@Test
	void aLineIsNotBookedToAMemberWhoPaysInEuroOrToNobody() throws Exception {
		long abroad = competitor("000044", "Iz", "Inostranstva", A_TOWN_ABROAD);

		long line = lineId(taken(statement(22).credit("IZ INOSTRANSTVA", "38.00", null, order())), 0);

		assertThat(refusalOf(booked(abroad, "38.00", line), 400)).isEqualTo("theMemberDoesNotPayInDinars");
		assertThat(refusalOf(booked(999999L, "38.00", line), 400)).isEqualTo("theCompetitorDoesNotExist");
		assertThat(paymentCount()).isZero();
	}

	/**
	 * A LINE WITH PARAS IS BOOKED IN WHOLE DINARS, ROUNDED DOWN (owner, 26.10.2026): 4.200,50 books as
	 * 4.200, and 4.201 or the paras themselves are refused, each with its own word. The line is the only
	 * source of the 4.200: the row is sent 4.200 and the line says 4.200,50.
	 */
	@Test
	void aLineWithParasIsBookedInWholeDinarsRoundedDown() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);

		long line = lineId(taken(statement(27).credit("MARKO MARKOVIĆ", "4200.50", null, order())), 0);

		assertThat(refusalOf(booked(marko, "4201", line), 400)).isEqualTo("theAmountIsNotTheStatementLines");
		assertThat(refusalOf(booked(marko, "4200.50", line), 400)).isEqualTo("theAmountIsNotWhole");
		assertThat(booked(marko, "4200", line).getStatus()).isEqualTo(201);
		assertThat(db.sql("select received from payment").query(BigDecimal.class).single())
				.isEqualByComparingTo("4200");
	}

	/**
	 * „ALREADY RECORDED" IS ASKED OF THE SEASON THE LINE WAS TAKEN FOR, and not of the season on sale today:
	 * a member who holds the season on sale and not the line's own is not „already recorded" for that line.
	 */
	@Test
	void alreadyRecordedIsAskedOfTheLinesOwnSeason() throws Exception {
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		bookedByHand(dusko);

		long line = lineId(taken(statement(28).credit("DUŠKO KUNIĆ", EXPECTED, null, order())), 0);

		assertThat(states(waiting())).containsExactly("alreadyRecorded");

		db.sql("update bank_statement_line set season = ? where id = ?").params(SEASON - 1, line).update();

		assertThat(states(waiting())).containsExactly("waiting");
	}

	/**
	 * THE HARMLESS REPEAT BINDS THE LINE TO THE PAYMENT IT FOUND: „Potvrda stavke izvoda koja nađe već upisanu uplatu
	 * veže stavku za tu uplatu” (owner, 20.12.2026), which changes the rule this case held until then, „samo nova
	 * uplata ide na stavku”. A member booked by hand: the statement leaves his line waiting as „Već evidentirano”, and
	 * the press on it answers the repeat and writes his payment onto the line.
	 */
	@Test
	void aMemberAlreadyBookedHasTheLineBoundToHisPaymentWhenItIsConfirmed() throws Exception {
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		bookedByHand(dusko);

		long line = lineId(taken(statement(23).credit("NEKO ZA DUŠKA", EXPECTED, null, order())), 0);

		assertThat(db.sql("select payment_id is null from bank_statement_line where id = ?").param(line)
				.query(Boolean.class).single()).as("the statement bound the line by itself").isTrue();
		assertThat(booked(dusko, EXPECTED, line).getStatus()).isEqualTo(200);
		assertThat(db.sql("select payment_id from bank_statement_line where id = ?").param(line)
				.query(Long.class).single())
				.isEqualTo(db.sql("select id from payment where competitor_id = ?").param(dusko)
						.query(Long.class).single());
		assertThat(told()).as("binding a line to the payment that stands writes no payment, so tells nobody again")
				.containsExactly(dusko + " " + THE_PAYMENT_SUBJECT);
	}

	/**
	 * A LINE BOOKED TO A MEMBER WHO HAS SINCE BEEN DELETED STAYS BOOKED, TO NOBODY, AND WAITS FOR NOBODY.
	 *
	 * <p>Since V79 his payment outlives him without a pointer at him (PDL, 29.10.2026, „Brisanje profila
	 * više ne sme da briše uplate"), so the line still names it and the money was booked. A namesake who
	 * stays is the other source the answer could come from: read off the payment's member rather than
	 * off the line, the line would be suggested to him, or marked as his, when the statement is taken
	 * again.
	 */
	@Test
	void aLineBookedToAMemberSinceDeletedStaysBookedToNobody() throws Exception {
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);

		ASyntheticStatement statement = statement(24).credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order());

		assertThat(confirmedReliable(lineId(taken(statement), 0))).containsExactly("booked");

		competitor("000099", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		db.sql("delete from competitor where id = ?").param(marko).update();

		JsonNode again = taken(statement);

		assertThat(states(again)).as("the line his payment was booked from no longer reads as booked")
				.containsExactly("booked");
		assertThat(again.get("lines").get(0).get("member").isNull())
				.as("a booked line names a member the payment no longer has").isTrue();
		assertThat(waiting()).as("a booked line waits again").isEmpty();
	}

	/**
	 * A LINE THAT NAMED A MAN SINCE DELETED IS NEVER RELIABLE FOR A NAMESAKE WHO WAS SUGGESTED BESIDE HIM (review of
	 * PR 1062, N2), and a person may still confirm it. The one deleted is the second of the two suggested. A line of
	 * another man is the control that nothing else is held back, and a line of a second pair of namesakes, of another
	 * amount, keeps the reason it has of its own.
	 */
	@Test
	void aLineThatSuggestedADeletedNamesakeIsNotReliableForTheOneWhoStays() throws Exception {
		long stays = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		competitor("000028", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);
		competitor("000041", "Petar", "Petrovic", A_TOWN_IN_SERBIA);
		competitor("000042", "Petar", "Petrovic", A_TOWN_IN_SERBIA);

		ASyntheticStatement statement = statement(61)
				.credit("MARKO MARKOVIĆ", EXPECTED, null, order())
				.credit("PETAR PETROVIĆ", "4100.00", null, order())
				.credit("JANKO JANKOVIĆ", EXPECTED, null, order());
		JsonNode before = taken(statement);

		assertThat(candidates(before, 0)).hasSize(2).startsWith(stays);

		deletedByTheAdministration("000028");
		deletedByTheAdministration("000042");

		JsonNode after = taken(statement);

		assertThat(field(after, "waitsBecause"))
				.containsExactly("pairedMemberLeft", "notTheExpectedAmount", "reliable");
		assertThat(candidates(after, 0)).containsExactly(stays);
		assertThat(confirmedReliable(lineId(before, 0), lineId(before, 2))).containsExactly("notReliable", "booked");
		assertThat(booked(stays, "4200", lineId(before, 0)).getStatus()).as("a person confirms it").isEqualTo(201);
	}

	/**
	 * THE SAME FOR A LINE „VEĆ EVIDENTIRANO” WHOSE MAN WAS DELETED AND WHOSE NAME A LATER MEMBER CARRIES.
	 */
	@Test
	void aLineOfADeletedManIsNotReliableForALaterMemberOfHisName() throws Exception {
		long gone = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		exempt(gone);

		ASyntheticStatement statement = statement(62).credit("MARKO MARKOVIĆ", EXPECTED, null, order());
		JsonNode before = taken(statement);

		assertThat(states(before)).containsExactly("alreadyRecorded");

		deletedByTheAdministration("000027");
		long later = competitor("000029", "Marko", "Markovic", A_TOWN_IN_SERBIA);

		JsonNode after = taken(statement);

		assertThat(candidates(after, 0)).containsExactly(later);
		assertThat(field(after, "waitsBecause")).containsExactly("pairedMemberLeft");
		assertThat(confirmedReliable(lineId(before, 0))).containsExactly("notReliable");
		assertThat(booked(later, "4200", lineId(before, 0)).getStatus()).as("a person confirms it").isEqualTo(201);
	}

	private void deletedByTheAdministration(String memberNumber) throws Exception {
		assertThat(http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.delete("/api/competitors/" + memberNumber + "?account=delete").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie)))
				.andReturn().getResponse().getStatus()).isEqualTo(204);
	}

	/* ------------------------------------------------------------------------------------
	   „NIJE ČLANARINA" (owner, 25.10.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * A LINE SET ASIDE IS CLOSED WITHOUT A BOOKING, NAMES WHO CLOSED IT AND WHEN, WAITS NO MORE, and reads
	 * as set aside when its statement is taken again. The other line still waits.
	 */
	@Test
	void aLineSetAsideIsClosedWithWhoAndWhenAndWaitsNoMore() throws Exception {
		ASyntheticStatement statement = statement(24)
				.credit("DONATOR PRVI", "1000.00", null, order())
				.credit("NEKO DRUGI", "50.00", null, order());
		long first = lineId(taken(statement), 0);

		assertThat(setAsideAs(first, moderatorCookie).getStatus()).isEqualTo(204);

		assertThat(db.sql("select set_aside_by_name || ' ' || (set_aside_at = ?) || ' ' || (set_aside_by ="
						+ " (select id from account where email = ?)) from bank_statement_line where id = ?")
				.params(Timestamp.from(NOW), MODERATOR, first).query(String.class).single())
				.isEqualTo("Blagajnik Izvoda true true");
		assertThat(payers(waiting())).containsExactly("NEKO DRUGI");
		assertThat(states(taken(statement))).containsExactly("setAside", "waiting");
		assertThat(paymentCount()).isZero();
	}

	@Test
	void aLineSetAsideOrBookedCannotBeSetAsideAgainAndAnUnknownOneIsNotThere() throws Exception {
		competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(25)
				.credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order())
				.credit("DONATOR", "10.00", null, order()));

		assertThat(confirmedReliable(lineId(taken, 0))).containsExactly("booked");
		assertThat(setAsideAs(lineId(taken, 1), moderatorCookie).getStatus()).isEqualTo(204);
		assertThat(refusalOf(setAsideAs(lineId(taken, 1), moderatorCookie), 409)).isEqualTo("theStatementLineIsSettled");
		assertThat(refusalOf(setAsideAs(lineId(taken, 0), moderatorCookie), 409)).isEqualTo("theStatementLineIsSettled");
		assertThat(setAsideAs(999999L, moderatorCookie).getStatus()).isEqualTo(404);
		assertThat(db.sql("select count(*) from bank_statement_line where set_aside_at is not null")
				.query(Long.class).single()).isEqualTo(1);
	}

	@Test
	void settingALineAsideTakesTheTick() throws Exception {
		long line = lineId(taken(statement(26).credit("DONATOR", "10.00", null, order())), 0);

		assertThat(setAsideAs(line, noRightsCookie).getStatus()).isEqualTo(404);
		assertThat(http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.post("/api/statements/lines/" + line + "/set-aside").with(csrf()))
				.andReturn().getResponse().getStatus()).isEqualTo(401);
		assertThat(db.sql("select count(*) from bank_statement_line where set_aside_at is not null")
				.query(Long.class).single()).isZero();
	}

	/* ------------------------------------------------------------------------------------
	   „POTVRDI SVE POUZDANE (N)" (owner, 19.12.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * THE GROUP BOOKS THE LINES IT NAMES THAT ARE STILL RELIABLE, AND SAYS WHAT EACH CAME TO. Six reliable lines of six
	 * men, every one with exactly the expected amount and a reference of the season:
	 * <ul>
	 * <li>Prvi is named and books;
	 * <li>Drugi is reliable and NOT named: „Potvrdi sve pouzdane (N)" is what the person saw, so a line read as
	 * reliable when the group arrives is not booked unless he sent it;
	 * <li>Treći was confirmed alone while the window was open („Stavka proknjižena pojedinačno dok je prozor otvoren ne
	 * ulazi više u grupnu potvrdu"), and Četvrti set aside: both are settled;
	 * <li>Peti was freed of the fee meanwhile, so he holds the season and his line is for a person now: not reliable;
	 * <li>Šesti sent less, which was never reliable; and a key that is no line is settled.
	 * </ul>
	 * Every one of them is another man, so a booking written for the wrong line books the wrong man.
	 */
	@Test
	void theGroupBooksTheLinesItNamesThatAreStillReliableAndSaysWhatEachCameTo() throws Exception {
		long prvi = competitor("000061", "Prvi", "Pouzdan", A_TOWN_IN_SERBIA);
		long drugi = competitor("000062", "Drugi", "Pouzdan", A_TOWN_IN_SERBIA);
		long treci = competitor("000063", "Treci", "Pouzdan", A_TOWN_IN_SERBIA);
		competitor("000064", "Cetvrti", "Pouzdan", A_TOWN_IN_SERBIA);
		long peti = competitor("000065", "Peti", "Pouzdan", A_TOWN_IN_SERBIA);
		competitor("000066", "Sesti", "Pouzdan", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(40)
				.credit("PRVI POUZDAN", EXPECTED, "2028000061", order())
				.credit("DRUGI POUZDAN", EXPECTED, "2028000062", order())
				.credit("TRECI POUZDAN", EXPECTED, "2028000063", order())
				.credit("CETVRTI POUZDAN", EXPECTED, "2028000064", order())
				.credit("PETI POUZDAN", EXPECTED, "2028000065", order())
				.credit("SESTI POUZDAN", "4100.00", "2028000066", order()));

		assertThat(field(taken, "waitsBecause")).containsExactly("reliable", "reliable", "reliable", "reliable",
				"reliable", "notTheExpectedAmount");

		assertThat(booked(treci, EXPECTED, lineId(taken, 2)).getStatus()).isEqualTo(201);
		assertThat(setAsideAs(lineId(taken, 3), moderatorCookie).getStatus()).isEqualTo(204);
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values (?, ?, 'feeExempt', 'Probni Odbor', timestamptz '2027-11-20 10:00:00+00')")
				.params(peti, SEASON).update();

		assertThat(confirmedReliable(lineId(taken, 0), lineId(taken, 2), lineId(taken, 3), lineId(taken, 4),
				lineId(taken, 5), 999999L))
				.containsExactly("booked", "settled", "settled", "notReliable", "notReliable", "settled");

		assertThat(db.sql("select competitor_id || '|' || season || '|' || coalesce(reference, '-') || '|' || method"
						+ " || '|' || received from payment order by competitor_id").query(String.class).list())
				.containsExactly(prvi + "|2028|2028000061|ips|4200.00", treci + "|2028|-|ips|4200.00");
		assertThat(told()).as("one message a payment written, by hand or from the group, and none for a line left")
				.containsExactly(prvi + " " + THE_PAYMENT_SUBJECT, treci + " " + THE_PAYMENT_SUBJECT);
		assertThat(db.sql("select count(*) from payment where competitor_id = ?").param(drugi)
				.query(Long.class).single()).as("a reliable line the group did not name was booked").isZero();
		assertThat(db.sql("select payment_id = (select id from payment where competitor_id = ?) from"
						+ " bank_statement_line where id = ?").params(prvi, lineId(taken, 0))
				.query(Boolean.class).single()).isTrue();
	}

	/**
	 * THE GROUP BOOKS THROUGH THE ONE BODY „POTVRDI" BOOKS THROUGH, AND A REFUSAL OF IT IS SAID FOR THAT LINE ALONE: a
	 * payment of another member typed by hand with Marko's reference keeps Marko's reliable line from being booked
	 * (`theReferenceIsTaken`, {@code BookingAPayment}), and Janko's line beside it books.
	 */
	@Test
	void aRefusalOfTheBookingIsSaidForItsLineAndTheOthersBook() throws Exception {
		competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long janko = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);
		long other = competitor("000032", "Treci", "Covek", A_TOWN_IN_SERBIA);

		MockHttpServletResponse typed = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.post("/api/payments").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"competitorId\": " + other + ", \"received\": " + EXPECTED
								+ ", \"useTheBalance\": false, \"method\": \"ips\", \"reference\": \"2028000027\"}"))
				.andReturn().getResponse();

		assertThat(typed.getStatus()).as(typed.getContentAsString()).isEqualTo(201);

		JsonNode taken = taken(statement(41)
				.credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order())
				.credit("JANKO JANKOVIĆ", EXPECTED, "2028000031", order()));

		MockHttpServletResponse answer = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.post("/api/statements/lines/confirm-reliable").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"lines\": [" + lineId(taken, 0) + ", " + lineId(taken, 1) + "]}"))
				.andReturn().getResponse();
		JsonNode outcomes = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));

		assertThat(outcomes.get(0).get("outcome").asString()).isEqualTo("refused");
		assertThat(outcomes.get(0).get("reason").asString()).isEqualTo("theReferenceIsTaken");
		assertThat(outcomes.get(1).get("outcome").asString()).isEqualTo("booked");
		assertThat(outcomes.get(1).get("reason").isNull()).isTrue();
		assertThat(db.sql("select competitor_id from payment order by competitor_id").query(Long.class).list())
				.containsExactly(janko, other);
		assertThat(told()).as("the man whose line was refused is told nothing")
				.containsExactly(janko + " " + THE_PAYMENT_SUBJECT, other + " " + THE_PAYMENT_SUBJECT);
	}

	/** A GROUP OF NOTHING IS A FORM NOT FILLED IN, and the group takes the tick of the payments. */
	@Test
	void aGroupOfNothingIsRefusedAndTheGroupTakesTheTick() throws Exception {
		competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long line = lineId(taken(statement(42).credit("MARKO MARKOVIĆ", EXPECTED, "2028000027", order())), 0);

		for (String body : List.of("{}", "{\"lines\": []}", "{\"lines\": [null]}")) {
			assertThat(refusalOf(postedAs("/api/statements/lines/confirm-reliable", body, moderatorCookie), 400))
					.isEqualTo("theFormIsNotComplete");
		}

		String one = "{\"lines\": [" + line + "]}";

		assertThat(postedAs("/api/statements/lines/confirm-reliable", one, noRightsCookie).getStatus()).isEqualTo(404);
		assertThat(postedAs("/api/statements/lines/confirm-reliable", one, null).getStatus()).isEqualTo(401);
		assertThat(paymentCount()).isZero();
	}

	/* ------------------------------------------------------------------------------------
	   WHAT SENDS A RELIABLE MAN TO A PERSON (owner, 19.12.2026 and 20.12.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * „AKO OSOBA ZA ISTU SEZONU VEĆ IMA … EVIDENTIRANU UPLATU …, NOVA STAVKA IDE NA RUČNU PROVERU" (owner, 19.12.2026),
	 * and „Sezona u kojoj član ima samo storniranu uplatu: nova stavka ide na ručnu proveru" (20.12.2026, phase 3 (c)).
	 * Three men, each of whom the line would be reliable for on its own: one left the season on its payment
	 * („Odustajanje", the payment stands without the membership), one had it cancelled, and the third has a payment
	 * standing for the season BEFORE, which is no question about this one.
	 */
	@Test
	void aPaymentThatStandsOrWasCancelledForTheSeasonSendsTheLineToAPerson() throws Exception {
		long stands = competitor("000071", "Odustao", "Ranije", A_TOWN_IN_SERBIA);
		long cancelled = competitor("000072", "Storniran", "Ranije", A_TOWN_IN_SERBIA);
		long before = competitor("000073", "Proslogodisnji", "Platio", A_TOWN_IN_SERBIA);
		bookedByHand(stands);
		bookedByHand(cancelled);
		cancelledAs(stands, "000071", SEASON, "withdrawal");
		cancelledAs(cancelled, "000072", SEASON, "paymentReversed");
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state,"
						+ " recorded_at, recorded_by_name, received) values (?, ?, (select id from price_row"
						+ " order by id limit 1), 4200.00, 'RSD', 0, 'ips', 'recorded', now(), 'Probni', 4200.00)")
				.params(before, SEASON - 1).update();

		JsonNode taken = taken(statement(43)
				.credit("ODUSTAO RANIJE", EXPECTED, null, order())
				.credit("STORNIRAN RANIJE", EXPECTED, null, order())
				.credit("PROSLOGODISNJI PLATIO", EXPECTED, null, order()));

		assertThat(field(taken, "waitsBecause")).containsExactly("aPaymentStands", "aCancelledPayment", "reliable");
	}

	/**
	 * A LINE TAKEN FOR A SEASON NO LONGER ON SALE WAITS FOR A PERSON: „Stavka učitana do 20.11, a potvrđena od 21.11,
	 * kupuje sezonu u prodaji na dan klika … takva stavka nikad ne ulazi u grupnu potvrdu" (owner, 20.12.2026, phase 3
	 * (d)). The season it was taken for is set as a taking of a year ago set it, so the same line with this season
	 * is reliable and the group books it; with the other it is not, and the group does not.
	 */
	@Test
	void aLineOfASeasonNoLongerOnSaleIsNeverInTheGroup() throws Exception {
		competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long line = lineId(taken(statement(44).credit("MARKO MARKOVIĆ", EXPECTED, null, order())), 0);

		db.sql("update bank_statement_line set season = ? where id = ?").params(SEASON - 1, line).update();

		assertThat(waiting().get(0).get("waitsBecause").asString()).isEqualTo("notTheSeasonOnSale");
		assertThat(confirmedReliable(line)).containsExactly("notReliable");
		assertThat(paymentCount()).isZero();

		db.sql("update bank_statement_line set season = ? where id = ?").params(SEASON, line).update();

		assertThat(confirmedReliable(line)).containsExactly("booked");
	}

	/* ------------------------------------------------------------------------------------
	   „ODVEŽI STAVKU" (owner, 20.12.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * A LINE PAIRED WITH A MAN IS UNBOUND FROM HIM, WITH WHO AND WHEN, AND RETURNS TO A PERSON: „stavka izvoda se vraća
	 * u „Ručnu proveru”, uz zapis ko i kad, bez obaveznog razloga." From then on it names nobody, so it is no task of
	 * his and is not reliable even with the amount and the name that made it so. His other line, paired with him for
	 * the same season, is not unbound with it.
	 */
	@Test
	void aLineUnboundFromTheManItWasPairedWithNamesHimNoMoreAndWaitsForAPerson() throws Exception {
		long mila = competitor("000081", "Mila", "Milic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(45)
				.credit("MILA MILIC", EXPECTED, null, order())
				.credit("MILIC MILA, ULICA 3", "100.00", null, order()));

		assertThat(firstCandidates(taken)).containsExactly(mila, mila);

		assertThat(postedAs(unbindAt(lineId(taken, 0)), whom(mila), moderatorCookie).getStatus()).isEqualTo(204);

		assertThat(db.sql("select competitor_id || ' ' || unbound_by_name || ' ' || (unbound_at = ?) || ' '"
						+ " || (unbound_by = (select id from account where email = ?)) from bank_statement_line_unbound"
						+ " where line_id = ?").params(Timestamp.from(NOW), MODERATOR, lineId(taken, 0))
				.query(String.class).single())
				.isEqualTo(mila + " Blagajnik Izvoda true true");

		JsonNode lines = waiting();

		assertThat(lines.get(0).get("candidates")).isEmpty();
		assertThat(lines.get(0).get("waitsBecause").asString()).isEqualTo("unbound");
		assertThat(lines.get(1).get("candidates").get(0).get("competitorId").asLong()).isEqualTo(mila);
		assertThat(confirmedReliable(lineId(taken, 0))).containsExactly("notReliable");
	}

	/**
	 * A LINE THAT NAMES NOBODY IS NOT UNBOUND BECAUSE ANOTHER LINE IS (review of PR 943, round 2, S1): „unbound” is
	 * said of the line that has a row of its own, and a donor's line beside it waits as one nobody is named for.
	 */
	@Test
	void aLineThatNamesNobodyIsNotSaidToBeUnboundBecauseAnotherLineOfTheStatementIs() throws Exception {
		long mila = competitor("000081", "Mila", "Milic", A_TOWN_IN_SERBIA);

		JsonNode taken = taken(statement(49)
				.credit("MILA MILIC", EXPECTED, null, order())
				.credit("DONATOR", "10.00", null, order()));

		assertThat(postedAs(unbindAt(lineId(taken, 0)), whom(mila), moderatorCookie).getStatus()).isEqualTo(204);

		String unboundOne = null;
		String donors = null;

		for (JsonNode one : waiting()) {
			if (one.get("id").asLong() == lineId(taken, 0)) {
				unboundOne = one.get("waitsBecause").asString();
			} else if (one.get("id").asLong() == lineId(taken, 1)) {
				donors = one.get("waitsBecause").asString();
			}
		}

		assertThat(unboundOne).isEqualTo("unbound");
		assertThat(donors).as("a line nobody is named for waits as that, whichever other line was unbound").isEqualTo("nobodyNamed");
	}

	/**
	 * A LINE NAMING TWO NAMESAKES IS PAIRED WITH NOBODY, SO NEITHER IS UNBOUND FROM IT; and once one of them is unbound
	 * through his own line… there is no such line: „Odveži" stands only where the line is paired with that man. The
	 * refusals: a line paired with somebody else, a line already recorded, a line settled, a line nobody kept, a form
	 * with nobody in it, and the tick.
	 */
	@Test
	void aLineIsUnboundOnlyFromTheOneManItIsPairedWith() throws Exception {
		long ana = competitor("000006", "Ana", "Anić", A_TOWN_IN_SERBIA);
		competitor("000007", "Ana", "Anić", A_TOWN_IN_SERBIA);
		long marko = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long dusko = competitor("000004", "Duško", "Kunić", A_TOWN_IN_SERBIA);
		bookedByHand(dusko);

		JsonNode taken = taken(statement(46)
				.credit("ANA ANIĆ", EXPECTED, null, order())
				.credit("MARKO MARKOVIĆ", EXPECTED, null, order())
				.credit("DUŠKO KUNIĆ", EXPECTED, null, order())
				.credit("DONATOR", "10.00", null, order()));

		assertThat(refusalOf(postedAs(unbindAt(lineId(taken, 0)), whom(ana), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsNotHis");
		assertThat(refusalOf(postedAs(unbindAt(lineId(taken, 1)), whom(ana), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsNotHis");
		assertThat(refusalOf(postedAs(unbindAt(lineId(taken, 2)), whom(dusko), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsNotHis");
		assertThat(setAsideAs(lineId(taken, 3), moderatorCookie).getStatus()).isEqualTo(204);
		assertThat(refusalOf(postedAs(unbindAt(lineId(taken, 3)), whom(marko), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsSettled");
		assertThat(postedAs(unbindAt(999999L), whom(marko), moderatorCookie).getStatus()).isEqualTo(404);
		assertThat(refusalOf(postedAs(unbindAt(lineId(taken, 1)), "{}", moderatorCookie), 400))
				.isEqualTo("theFormIsNotComplete");
		assertThat(postedAs(unbindAt(lineId(taken, 1)), whom(marko), noRightsCookie).getStatus()).isEqualTo(404);
		assertThat(postedAs(unbindAt(lineId(taken, 1)), whom(marko), null).getStatus()).isEqualTo(401);
		assertThat(db.sql("select count(*) from bank_statement_line_unbound").query(Long.class).single()).isZero();
	}

	/* ------------------------------------------------------------------------------------
	   THE PAYMENT OF AN EXEMPT MEMBER GOES ONTO HIS BALANCE (owner, 20.12.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * „UPLATA OD ČLANA KOJI JE ZA TU SEZONU VEĆ OSLOBOĐEN: „POTVRDI” PREDLAŽE DA CEO IZNOS UĐE U NJEGOV BALANS KAO
	 * KREDIT, A OSLOBOĐENJE OSTAJE." The whole amount in whole dinars, one surplus in his book naming the line, the
	 * line credited to him and waiting no more, the exemption standing, no payment. Another exempt member, named by no
	 * line, is the other source the credit could land on.
	 */
	@Test
	void theLineOfAnExemptMemberGoesWholeOntoHisBalanceAndTheExemptionStays() throws Exception {
		long stevan = competitor("000003", "Stevan", "Ilić", A_TOWN_IN_SERBIA);
		long other = competitor("000002", "Drugi", "Oslobodjen", A_TOWN_IN_SERBIA);
		exempt(stevan);
		exempt(other);

		ASyntheticStatement statement = statement(47).credit("STEVAN ILIĆ", "2400.50", null, order());
		long line = lineId(taken(statement), 0);

		assertThat(states(waiting())).containsExactly("alreadyRecorded");

		MockHttpServletResponse answer = postedAs(toTheBalanceAt(line), whom(stevan), moderatorCookie);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(201);
		assertThat(mapper.readTree(answer.getContentAsString()).get("amount").decimalValue()).isEqualByComparingTo("2400");
		assertThat(db.sql("select competitor_id || '|' || amount || '|' || currency || '|' || reason || '|' || season"
						+ " || '|' || statement_line_id || '|' || recorded_by_name from balance_entry")
				.query(String.class).list())
				.containsExactly(stevan + "|2400.00|RSD|overpayment|2028|" + line + "|Blagajnik Izvoda");
		assertThat(db.sql("select credited_by_name || ' ' || (credited_at = ?) || ' ' || (credited_by = (select id from"
						+ " account where email = ?)) from bank_statement_line where id = ?")
				.params(Timestamp.from(NOW), MODERATOR, line).query(String.class).single())
				.isEqualTo("Blagajnik Izvoda true true");
		assertThat(db.sql("select basis from membership where competitor_id = ? and season = ?")
				.params(stevan, SEASON).query(String.class).single()).isEqualTo("feeExempt");
		assertThat(paymentCount()).isZero();
		assertThat(waiting()).isEmpty();
		assertThat(states(taken(statement))).containsExactly("credited");
		assertThat(member(taken(statement), 0)).isEqualTo(stevan);
	}

	/**
	 * WHAT IS NOT A CREDIT OF AN EXEMPT MEMBER: a member who holds the season on a payment, or not at all; a member who
	 * pays in euro; a line settled or credited already; a line nobody kept; nobody; a form with nobody in it; and a line
	 * that gave its one surplus already (V126), as a database that holds such a surplus would. And the tick.
	 */
	@Test
	void aCreditIsRefusedToAnybodyButAnExemptMemberInDinarsOnALineThatStillWaits() throws Exception {
		long stevan = competitor("000003", "Stevan", "Ilić", A_TOWN_IN_SERBIA);
		long paid = competitor("000027", "Marko", "Markovic", A_TOWN_IN_SERBIA);
		long nothing = competitor("000031", "Janko", "Jankovic", A_TOWN_IN_SERBIA);
		long abroad = competitor("000044", "Iz", "Inostranstva", A_TOWN_ABROAD);
		long onTheBalance = competitor("000052", "Bilja", "Balansovic", A_TOWN_IN_SERBIA);
		exempt(stevan);
		exempt(abroad);
		bookedByHand(paid);
		/* HIS SEASON STANDS ON HIS BALANCE (review of PR 943, S2): neither a payment nor an exemption, so no credit. */
		long spent = db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, -600.00, 'RSD', 'membership', ?, timestamptz '2027-11-20 10:00:00+00',"
						+ " 'Probni Odbor') returning id")
				.params(onTheBalance, SEASON).query(Long.class).single();

		db.sql("insert into membership (competitor_id, season, basis, balance_entry_id) values (?, ?, 'balance', ?)")
				.params(onTheBalance, SEASON, spent).update();

		JsonNode taken = taken(statement(48)
				.credit("STEVAN ILIĆ", "2400.00", null, order())
				.credit("DONATOR", "10.00", null, order())
				.credit("NEKO TRECI", "500.00", null, order()));
		long line = lineId(taken, 0);

		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(paid), moderatorCookie), 409))
				.isEqualTo("theMemberIsNotExempt");
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(nothing), moderatorCookie), 409))
				.isEqualTo("theMemberIsNotExempt");
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(onTheBalance), moderatorCookie), 409))
				.isEqualTo("theMemberIsNotExempt");
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(abroad), moderatorCookie), 400))
				.isEqualTo("theMemberDoesNotPayInDinars");
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(999999L), moderatorCookie), 400))
				.isEqualTo("theCompetitorDoesNotExist");
		assertThat(refusalOf(postedAs(toTheBalanceAt(999999L), whom(stevan), moderatorCookie), 400))
				.isEqualTo("theStatementLineIsNotKnown");
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), "{}", moderatorCookie), 400))
				.isEqualTo("theFormIsNotComplete");
		assertThat(setAsideAs(lineId(taken, 1), moderatorCookie).getStatus()).isEqualTo(204);
		assertThat(refusalOf(postedAs(toTheBalanceAt(lineId(taken, 1)), whom(stevan), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsSettled");

		/* A SURPLUS THAT STANDS FOR A LINE THAT STILL WAITS, written as a database holding one would hold it. */
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, statement_line_id,"
						+ " occurred_at, recorded_by_name) values (?, 500.00, 'RSD', 'overpayment', ?, ?, now(), 'Probni')")
				.params(nothing, SEASON, lineId(taken, 2)).update();
		assertThat(refusalOf(postedAs(toTheBalanceAt(lineId(taken, 2)), whom(stevan), moderatorCookie), 409))
				.isEqualTo("theStatementLineHasGivenItsSurplus");

		assertThat(postedAs(toTheBalanceAt(line), whom(stevan), noRightsCookie).getStatus()).isEqualTo(404);
		assertThat(postedAs(toTheBalanceAt(line), whom(stevan), null).getStatus()).isEqualTo(401);

		assertThat(postedAs(toTheBalanceAt(line), whom(stevan), moderatorCookie).getStatus()).isEqualTo(201);
		assertThat(refusalOf(postedAs(toTheBalanceAt(line), whom(stevan), moderatorCookie), 409))
				.isEqualTo("theStatementLineIsSettled");
		assertThat(refusalOf(booked(stevan, "2400.00", line), 409)).isEqualTo("theStatementLineIsSettled");
		assertThat(setAsideAs(line, moderatorCookie).getStatus()).isEqualTo(409);
		assertThat(db.sql("select count(*) from balance_entry where competitor_id = ?").param(stevan)
				.query(Long.class).single()).isEqualTo(1);
	}

	private long lineId(JsonNode taken, int line) {
		return taken.get("lines").get(line).get("id").asLong();
	}

	private long paymentCount() {
		return db.sql("select count(*) from payment").query(Long.class).single();
	}

	/** Whom a line was booked or credited to, or who already holds its season. */
	private static long member(JsonNode taken, int line) {
		return taken.get("lines").get(line).get("member").get("competitorId").asLong();
	}

	private static String unbindAt(long line) {
		return "/api/statements/lines/" + line + "/unbind";
	}

	private static String toTheBalanceAt(long line) {
		return "/api/statements/lines/" + line + "/to-the-balance";
	}

	private static String whom(long competitorId) {
		return "{\"competitorId\": " + competitorId + "}";
	}

	/** A POST of a JSON body by whoever the cookie names; no cookie is a stranger. */
	private MockHttpServletResponse postedAs(String at, String body, String cookie) throws Exception {
		org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request =
				org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(at).with(csrf())
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON).content(body);

		return http.perform(cookie == null ? request : request.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	/** The season freed of the fee, with who and when, as the box writes it. */
	private void exempt(long competitorId) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values (?, ?, 'feeExempt', 'Probni Odbor', timestamptz '2027-11-20 10:00:00+00')")
				.params(competitorId, SEASON).update();
	}

	/** The season deactivated through the box in the column Članstvo, for one of the reasons. */
	private void cancelledAs(long competitorId, String memberNumber, int season, String reason) throws Exception {
		MockHttpServletResponse answer = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.delete("/api/members/" + memberNumber + "/membership").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"basis\": \"payment\", \"season\": " + season + ", \"reason\": \"" + reason
								+ "\"}"))
				.andReturn().getResponse();

		assertThat(answer.getStatus()).as(competitorId + " " + answer.getContentAsString()).isEqualTo(200);
	}

	/** Every message in an inbox, as „to subject”, by whom it is to; an empty {@code to_id} is the whole league. */
	private List<String> told() {
		return db.sql("select coalesce(to_id::text, 'everybody') || ' ' || subject from message order by to_id, id")
				.query(String.class).list();
	}

	/** „Potvrdi sve pouzdane (N)" over these lines, and what each came to. */
	private List<String> confirmedReliable(long... lines) throws Exception {
		StringBuilder ids = new StringBuilder();

		for (long line : lines) {
			ids.append(ids.isEmpty() ? "" : ", ").append(line);
		}

		MockHttpServletResponse answer = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.post("/api/statements/lines/confirm-reliable").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"lines\": [" + ids + "]}"))
				.andReturn().getResponse();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		List<String> outcomes = new ArrayList<>();
		mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8))
				.forEach(one -> outcomes.add(one.get("outcome").asString()));

		return outcomes;
	}

	/** The row on the Payments screen, opened from a line, pressing „Aktiviraj" with the box ticked. */
	private MockHttpServletResponse booked(long competitorId, String received, Long line) throws Exception {
		return bookedAs(competitorId, received, line, moderatorCookie);
	}

	/** The same, by whoever the cookie names; a line of null is a payment typed by hand. */
	private MockHttpServletResponse bookedAs(long competitorId, String received, Long line, String cookie)
			throws Exception {
		return http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.post("/api/payments").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"competitorId\": " + competitorId + ", \"received\": " + received
								+ ", \"useTheBalance\": true, \"method\": \"ips\", \"statementLine\": " + line + "}"))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse setAsideAs(long line, String cookie) throws Exception {
		return http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.post("/api/statements/lines/" + line + "/set-aside").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	private String refusalOf(MockHttpServletResponse answer, int status) throws Exception {
		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(status);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get("reason").asString();
	}

	/* ------------------------------------------------------------------------------------
	   THE SETUP
	   ------------------------------------------------------------------------------------ */

	private ASyntheticStatement statement(int number) {
		return ASyntheticStatement.number(number).dated("16.11.2027");
	}

	/** A fresh order number of the bank, never the same twice in one case. */
	private String order() {
		orders++;

		return String.format("59%014d (19%014d-1)", orders, orders);
	}

	private String orderOf(JsonNode taken, int line) {
		return db.sql("select order_number from bank_statement_line where id = ?")
				.param(taken.get("lines").get(line).get("id").asLong()).query(String.class).single();
	}

	private JsonNode taken(ASyntheticStatement statement) throws Exception {
		MockHttpServletResponse answer = sent(file(statement.bytes()), moderatorCookie);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode waiting() throws Exception {
		MockHttpServletResponse answer = http.perform(get("/api/statements/lines")
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie)))
				.andReturn().getResponse();

		assertThat(answer.getStatus()).isEqualTo(200);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private static MockMultipartFile file(byte[] bytes) {
		return new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes);
	}

	private MockHttpServletResponse sent(MockMultipartFile file, String cookie) throws Exception {
		return http.perform(multipart("/api/statements").file(file).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	private String refusalOf(MockHttpServletResponse answer) throws Exception {
		assertThat(answer.getStatus()).isEqualTo(400);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get("reason").asString();
	}

	private static List<String> states(JsonNode taken) {
		List<String> values = new ArrayList<>();
		(taken.isArray() ? taken : taken.get("lines")).forEach(line -> values.add(line.get("state").asString()));

		return values;
	}

	private static List<String> field(JsonNode taken, String name) {
		List<String> values = new ArrayList<>();
		taken.get("lines").forEach(line -> values.add(line.get(name).asString()));

		return values;
	}

	private static List<Long> firstCandidates(JsonNode taken) {
		List<Long> values = new ArrayList<>();
		taken.get("lines").forEach(line -> values.add(line.get("candidates").isEmpty() ? null
				: line.get("candidates").get(0).get("competitorId").asLong()));

		return values;
	}

	private static List<Long> candidates(JsonNode taken, int line) {
		List<Long> values = new ArrayList<>();
		taken.get("lines").get(line).get("candidates").forEach(one -> values.add(one.get("competitorId").asLong()));

		return values;
	}

	private static List<String> payers(JsonNode lines) {
		List<String> values = new ArrayList<>();
		lines.forEach(line -> values.add(line.get("payer").asString()));

		return values;
	}

	/** A payment of this season booked on the payments screen, the way a moderator books one by hand. */
	private void bookedByHand(long competitorId) throws Exception {
		MockHttpServletResponse answer = http.perform(org.springframework.test.web.servlet.request
						.MockMvcRequestBuilders.post("/api/payments").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, moderatorCookie))
						.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
						.content("{\"competitorId\": " + competitorId + ", \"received\": " + EXPECTED
								+ ", \"useTheBalance\": false, \"method\": \"ips\"}"))
				.andReturn().getResponse();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(201);
	}

	private String account(String email, String role, String first, String last) {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " (?, ?, ?, (select id from role where code = ?))")
				.params(first, last, email, role).update();

		SecretToken session = ASessionOfACase.openFor(db, email, clock.instant());

		return session.secret();
	}

	private long competitor(String memberNumber, String first, String last, String town) {
		return db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, ?, ?,"
						+ " 'M', ?, " + town + ", null, null, 2027, ?, "
						+ " null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(memberNumber, first, last, java.sql.Date.valueOf(LocalDate.parse("1990-05-15")),
						String.format("00ccddeeff%06x", ++issued))
				.query(Long.class).single();
	}
}
