package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.payment.ReadingTheCode;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.mail.WhatTheWelcomeSays;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailSendException;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE LETTERS OF THE COLUMN AKCIJE ({@link RosterLetterApi}, owner, 19.12.2026 to 21.12.2026, phase 4 of the screen
 * Takmičari): who is written which, that a newer sending refuses a window that showed an older one, that a letter the
 * relay refused leaves nothing behind, and that a reminder takes its man out of the work list for fourteen days.
 *
 * <p><b>THE DAY IS 26.11.2027</b>, so the season on sale is 2028. <b>The axes are kept apart in the fixture</b>: the
 * man written to is never the one asking and never the only one of his kind (Tara is a second new registration, whose
 * row and letters must not move), the language of the account (English) is not the administrator's, the day of the
 * registration, the day of the sending and the day of reading are three days, and every refused letter is asked of a
 * man to whom ANOTHER letter of the column is offered, so a route that sent whatever it was asked fails.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class RosterLetterApiTest {

	private static final Instant TODAY = Instant.parse("2027-11-26T10:00:00Z");

	private static final String THE_SUPERADMIN = "superadmin-pisma@primer.rs";

	private static final String OVER_THE_PAYMENTS = "moderator-uplate-pisma@primer.rs";

	private static final String A_COMPETITOR = "takmicar-pisma@primer.rs";

	/** An administrator who is a member with a number of his own, so the sender and the man written to are two numbers. */
	private static final String THE_SENDER_WITH_A_NUMBER = "posiljalac-pisma@primer.rs";

	private static final String THE_SENDERS_NUMBER = "000777";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	@MockitoSpyBean
	private TheLetterAfterTheAddress afterTheAddress;

	@MockitoSpyBean
	private Postman postman;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private final Map<String, Long> ids = new HashMap<>();

	@BeforeEach
	void everyKindOfMan() {
		clock.moveTo(TODAY);
		doNothing().when(postman).send(any(Said.class), anyString());
		doNothing().when(postman).sendWith(any(Said.class), anyString(), any());

		/* A NEW REGISTRATION, confirmed, never a member, nine days old, who reads English: the reminder. */
		long sara = competitor(null, "Sara", "Sveza");
		ids.put("saraAccount", account("sara-pisma@primer.rs", sara, "2027-11-17 09:00:00+00", true, true, "en"));
		ids.put("sara", sara);

		/* A SECOND NEW REGISTRATION, five days old, from abroad: the reminder is offered and not yet due, and it is the
		   letter with PayPal and no code. */
		long tara = competitor(null, "Tara", "Tek");
		db.sql("update competitor set place_id = (select id from place where country_id = (select id from country"
				+ " where code = 'HR') order by rank limit 1) where id = ?").param(tara).update();
		ids.put("taraAccount", account("tara-pisma@primer.rs", tara, "2027-11-21 09:00:00+00", true, true, "sr"));
		ids.put("tara", tara);

		/* A REGISTRATION THAT NEVER CONFIRMED, its one link run out: a new link. */
		long uros = competitor(null, "Uros", "Uzalud");
		long urosAccount = account("uros-pisma@primer.rs", uros, "2027-11-10 09:00:00+00", false, true, "sr");
		db.sql("insert into email_verification_token (account_id, token_hash, expires_at)"
						+ " values (?, ?, timestamptz '2027-11-17 09:00:00+00')")
				.params(urosAccount, SecretToken.fresh().hash()).update();
		ids.put("uros", uros);
		ids.put("urosAccount", urosAccount);

		/* A MEMBER OF 2027 WHO HAS NOT RENEWED: a number and no season on sale, so the reminder with a sentence of his own
		   (owner, 21.12.2026, tacka g), and the reset. From Serbia, so the letter with the slip. */
		long rade = competitor("000004", "Rade", "Renic");
		HeldOn.season(db, rade, 2027, "payment");
		ids.put("radeAccount", account("rade-pisma@primer.rs", rade, "2026-11-01 10:00:00+00", true, true, "sr"));
		ids.put("rade", rade);

		/* THE SAME FROM ABROAD AND WHO READS ENGLISH: the letter with PayPal, and the number not Rade's. */
		long hana = competitor("000011", "Hana", "Hrvat");
		db.sql("update competitor set place_id = (select id from place where country_id = (select id from country"
				+ " where code = 'HR') order by rank limit 1) where id = ?").param(hana).update();
		HeldOn.season(db, hana, 2027, "payment");
		ids.put("hanaAccount", account("hana-pisma@primer.rs", hana, "2026-11-01 10:00:00+00", true, true, "en"));
		ids.put("hana", hana);

		/* A MEMBER WHO HOLDS THE SEASON ON SALE AND HAS A NUMBER: nothing to remind him of, the row does not offer it. */
		long dara = competitor("000012", "Dara", "Dobra");
		HeldOn.season(db, dara, 2028, "payment");
		ids.put("dara", dara);
		account("dara-pisma@primer.rs", dara, "2026-11-01 10:00:00+00", true, true, "sr");

		/* A MEMBER THE ADMINISTRATION ENTERED, with no password: the invitation, and neither a reset nor a link. */
		long bez = competitor("000009", "Bez", "Lozinke");
		ids.put("bez", bez);
		account("bez-pisma@primer.rs", bez, "2027-11-01 09:00:00+00", false, false, "sr");

		/* A MEMBER WITH NO ACCOUNT AT ALL. */
		long nada = competitor("000002", "Nada", "Nalogic");
		HeldOn.season(db, nada, 2028, "feeExempt");
		ids.put("nada", nada);

		/* A NEW REGISTRATION WHOSE MONEY WAITS ON A STATEMENT: no reminder while it does. */
		long milica = competitor(null, "Milica", "Tasic");
		account("milica-pisma@primer.rs", milica, "2027-11-01 09:00:00+00", true, true, "sr");
		ids.put("milica", milica);

		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
						+ " values ('160-0000000000001-11', 7, date '2027-11-25', timestamptz '2027-11-25 07:00:00+00',"
						+ " 'Blagajnik Probni') returning id")
				.query(Long.class).single();
		db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose, season)"
						+ " values (?, 1, 'NALOG-71', 'Milica Tasic', 4750.00, 'Clanarina', 2028)")
				.param(statement).update();

		/* A REGISTRATION WITH NO NUMBER THAT HOLDS THE SEASON ON SALE, which no route of the portal writes and the schema
		   allows: the row does not offer the reminder (he holds the season), and the route refuses it. */
		long petra = competitor(null, "Petra", "Prosla");
		HeldOn.season(db, petra, 2028, "feeExempt");
		ids.put("petraAccount", account("petra-pisma@primer.rs", petra, "2027-11-01 09:00:00+00", true, true, "sr"));
		ids.put("petra", petra);

		/* AN ACCOUNT WITH NO PASSWORD AND NO NUMBER: the invitation is addressed by the number, so no letter at all. */
		long ivo = competitor(null, "Ivo", "Bezbroja");
		account("ivo-pisma@primer.rs", ivo, "2027-11-01 09:00:00+00", false, false, "sr");

		staff(THE_SUPERADMIN, "superadmin", null);
		staff(THE_SENDER_WITH_A_NUMBER, "superadmin", null);
		db.sql("update account set competitor_id = ? where email = ?")
				.params(competitor(THE_SENDERS_NUMBER, "Posiljalac", "Pisma"), THE_SENDER_WITH_A_NUMBER).update();
		staff(OVER_THE_PAYMENTS, "moderator", "queue:payments");
		staff(A_COMPETITOR, "competitor", null);
	}

	@Test
	void aVisitorIsAskedToSignInAndWhoeverHasNoRightOverTheMembersIsToldThereIsNothingHere() throws Exception {
		assertThat(http.perform(post("/api/roster/" + ids.get("sara") + "/letter").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"kind\": \"reminder\", \"lastSent\": null}"))
				.andReturn().getResponse().getStatus()).isEqualTo(401);

		for (String refused : List.of(A_COMPETITOR, OVER_THE_PAYMENTS)) {
			assertThat(send(refused, "sara", "reminder", null).getStatus()).as(refused).isEqualTo(404);
		}

		verify(postman, never()).sendWith(any(Said.class), anyString(), any());
		assertThat(remembered(ids.get("saraAccount"))).isEmpty();
	}

	/**
	 * THE REMINDER GOES TO HIM, IN HIS LANGUAGE, WITH ITS OWN FIRST SENTENCE AND THE SLIP, AND IS REMEMBERED; the row
	 * leaves the work list for fourteen days from the sending and comes back on the day they end, not a moment earlier.
	 */
	@Test
	void aReminderGoesToHimInHisLanguageAndTakesHimOutOfTheWorkListForFourteenDays() throws Exception {
		assertThat(tasksOf("Sara Sveza")).containsExactly("reminder 2027-11-24");

		MockHttpServletResponse answer = send(THE_SUPERADMIN, "sara", "reminder", null);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answer.getContentAsString(StandardCharsets.UTF_8)).isEqualTo("{\"email\":\"sara-pisma@primer.rs\"}");

		ArgumentCaptor<Said> letter = ArgumentCaptor.forClass(Said.class);
		ArgumentCaptor<Postman.Slip> inTheBody = ArgumentCaptor.forClass(Postman.Slip.class);

		verify(postman, times(1)).sendWith(letter.capture(), eq("sara-pisma@primer.rs"), inTheBody.capture());
		assertThat(letter.getValue().body())
				.startsWith("A reminder that your membership fee for 2028 has not been paid yet.\n\n")
				.doesNotContain("Thank you for confirming")
				.contains("The payment for your first season has no reference number")
				.as("the plain text has no picture and says where the code is")
				.contains("scanning the QR code in the HTML version of this letter")
				.doesNotContain(WhatTheWelcomeSays.THE_PICTURE);
		/* THE HTML VERSION OF THE REMINDER IS THE SAME LETTER, with the reminder's own first sentence (owner, 21.12.2026,
		   „ostatak pisma isti") and the code below, in its own paragraph. */
		assertThat(inTheBody.getValue().html())
				.startsWith("A reminder that your membership fee for 2028 has not been paid yet.\n\n")
				.doesNotContain("Thank you for confirming")
				.contains("scanning the QR code below with your banking app")
				.contains("after the payment is recorded.\n\n" + WhatTheWelcomeSays.THE_PICTURE
						+ "\n\nThe same details are always on the My membership page");
		assertThat(remembered(ids.get("saraAccount"))).containsExactly("reminder " + TODAY);
		assertThat(remembered(ids.get("taraAccount"))).as("the other new registration").isEmpty();

		JsonNode sara = row(rosterFor(), "Sara Sveza");

		assertThat(sara.path("tasks").size()).as("out of the work list once a reminder went").isZero();
		assertThat(sara.path("lastSent").path("reminder").path("at").asString()).isEqualTo(TODAY.toString());
		assertThat(sara.path("letter").asString()).as("and the letter still stands in the row").isEqualTo("reminder");

		clock.moveTo(TODAY.plus(Duration.ofDays(14)).minusSeconds(1));
		assertThat(tasksOf("Sara Sveza")).as("a second before the fourteen days end").isEmpty();

		clock.moveTo(TODAY.plus(Duration.ofDays(14)));
		assertThat(tasksOf("Sara Sveza")).as("the day they end").containsExactly("reminder 2027-12-10");
	}

	/**
	 * A MEMBER WITH A NUMBER IS REMINDED IN THE SAME LETTER WITH HIS OWN SENTENCE ABOUT THE REFERENCE (owner,
	 * 21.12.2026, tacka g: „član sa brojem dobija svoju rečenicu o pozivu na broj (svoj članski broj) umesto „članski
	 * broj još nemaš”; ostatak pisma isti”): the season and HIS number, in the words and in the code of the slip, and
	 * not the number of the administrator who pressed it, who is a member too with a number that is not his.
	 */
	@Test
	void aMemberWithANumberIsRemindedWithTheReferenceOfHisOwnNumberAndNotTheSenders() throws Exception {
		assertThat(send(THE_SENDER_WITH_A_NUMBER, "rade", "reminder", null).getStatus()).isEqualTo(200);

		ArgumentCaptor<Said> slip = ArgumentCaptor.forClass(Said.class);
		ArgumentCaptor<Postman.Slip> picture = ArgumentCaptor.forClass(Postman.Slip.class);

		verify(postman, times(1)).sendWith(slip.capture(), eq("rade-pisma@primer.rs"), picture.capture());
		assertThat(slip.getValue().body())
				.startsWith("Podsećamo te da članarina za 2028. godinu još nije uplaćena.\n\n")
				.contains("Poziv na broj je 2028000004: čine ga godina i tvoj članski broj")
				.contains("Primalac: ").contains("Račun: ").contains("Iznos: ")
				.doesNotContain("Uplata za prvu sezonu").doesNotContain("članski broj dobijaš")
				.doesNotContain(THE_SENDERS_NUMBER);
		assertThat(new String(ReadingTheCode.in(picture.getValue().drawn().bytes()).bytes(), StandardCharsets.UTF_8))
				.as("the code he scans carries the same reference as the sentence").endsWith("|RO:2028000004")
				.doesNotContain(THE_SENDERS_NUMBER);
		assertThat(picture.getValue().html())
				.as("the HTML version carries the member's own reference too, and its own first sentence")
				.startsWith("Podsećamo te da članarina za 2028. godinu još nije uplaćena.\n\n")
				.contains("Poziv na broj je 2028000004: čine ga godina i tvoj članski broj")
				.contains("skeniranjem QR koda ispod u aplikaciji")
				.doesNotContain(THE_SENDERS_NUMBER);
		assertThat(remembered(ids.get("radeAccount"))).containsExactly("reminder " + TODAY);

		assertThat(send(THE_SENDER_WITH_A_NUMBER, "hana", "reminder", null).getStatus()).isEqualTo(200);

		ArgumentCaptor<Said> payPal = ArgumentCaptor.forClass(Said.class);

		verify(postman, times(1)).send(payPal.capture(), eq("hana-pisma@primer.rs"));
		assertThat(payPal.getValue().body())
				.startsWith("A reminder that your membership fee for 2028 has not been paid yet.\n\n")
				.contains("Put 2028000011 in the note of the payment")
				.doesNotContain("We will recognise the payment by your name").doesNotContain(THE_SENDERS_NUMBER);
		verify(postman, never()).sendWith(any(Said.class), eq("hana-pisma@primer.rs"), any());
	}

	/**
	 * „SERVER ODBIJA DRUGO SLANJE AKO JE U MEĐUVREMENU POSLATO NOVIJE” (owner, 21.12.2026): a window that showed
	 * „nikad” after a reminder went is refused, nothing goes and nothing is remembered; the window that showed the one
	 * that went sends. A reminder to Tara is no reminder to Sara: her „nikad” stands.
	 */
	@Test
	void aWindowThatShowedAnOlderSendingIsRefusedAndOneThatShowedTheNewestSends() throws Exception {
		assertThat(send(THE_SUPERADMIN, "tara", "reminder", null).getStatus()).as("another man's").isEqualTo(200);
		assertThat(send(THE_SUPERADMIN, "sara", "reminder", null).getStatus()).isEqualTo(200);

		long first = newest(ids.get("saraAccount"));
		MockHttpServletResponse stale = send(THE_SUPERADMIN, "sara", "reminder", null);

		assertThat(stale.getStatus()).isEqualTo(409);
		assertThat(stale.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.A_NEWER_ONE_WENT + "\"}");
		assertThat(remembered(ids.get("saraAccount"))).hasSize(1);
		assertThat(send(THE_SUPERADMIN, "sara", "reminder", first).getStatus()).isEqualTo(200);
		assertThat(remembered(ids.get("saraAccount"))).hasSize(2);
		/* THE NEWEST OF TWO, NOT THE OLDEST (review of PR 949, S2): the window that showed the first of the two sendings is
		   a window that has not seen the second, and is refused as the stale one above was. */
		MockHttpServletResponse theOlderOfTwo = send(THE_SUPERADMIN, "sara", "reminder", first);

		assertThat(theOlderOfTwo.getStatus()).isEqualTo(409);
		assertThat(theOlderOfTwo.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.A_NEWER_ONE_WENT + "\"}");
		assertThat(remembered(ids.get("saraAccount"))).hasSize(2);
		/* Sara's two with the slip, Tara's from abroad with PayPal and no picture. */
		verify(postman, times(2)).sendWith(any(Said.class), eq("sara-pisma@primer.rs"), any());
		verify(postman, times(1)).send(any(Said.class), eq("tara-pisma@primer.rs"));
	}

	/**
	 * „PRVI PODSETNIK U RADNOJ LISTI DOLAZI 7 DANA POSLE REGISTRACIJE ... A PISMO POSLE POTVRDE ADRESE SE NE RAČUNA ZA
	 * ROK RADNE LISTE ... SLEDEĆI PODSETNICI IDU 14 DANA POSLE PRETHODNOG PODSETNIKA” (owner, 21.12.2026, Takmičari
	 * faza 4, tačka k). The example he was shown: registration on day 0, confirmation and the letter on day 1, and the
	 * reminder in the work list on day 7 from the registration, not 14 days from the letter. The two things the
	 * answer could come from are told apart: the letter after the address went on day 1 (so a rule from that letter
	 * would say day 15), and the reminder the administration sends later is the one the fourteen days run from.
	 */
	@Test
	void theFirstReminderOfTheWorkListIsSevenDaysFromTheRegistrationWhateverLetterWentAfterTheAddress() throws Exception {
		long vera = competitor(null, "Vera", "Vesela");
		long veraAccount = account("vera-pisma@primer.rs", vera, "2027-11-10 09:00:00+00", true, true, "sr");
		ids.put("vera", vera);

		clock.moveTo(Instant.parse("2027-11-11T10:00:00Z"));
		afterTheAddress.sendTo(veraAccount);
		assertThat(remembered(veraAccount)).as("the letter went and is written under its own word")
				.containsExactly("afterTheAddress 2027-11-11T10:00:00Z");

		clock.moveTo(Instant.parse("2027-11-16T10:00:00Z"));
		assertThat(tasksOf("Vera Vesela")).as("the sixth day").isEmpty();

		clock.moveTo(Instant.parse("2027-11-18T10:00:00Z"));
		assertThat(tasksOf("Vera Vesela")).as("the eighth day of the example, from the registration and not from the letter")
				.containsExactly("reminder 2027-11-17");

		assertThat(send(THE_SUPERADMIN, "vera", "reminder", newest(veraAccount)).getStatus()).isEqualTo(200);
		assertThat(tasksOf("Vera Vesela")).as("out of the list once a reminder went").isEmpty();

		clock.moveTo(Instant.parse("2027-12-01T10:00:00Z"));
		assertThat(tasksOf("Vera Vesela")).as("thirteen days after the reminder").isEmpty();

		clock.moveTo(Instant.parse("2027-12-02T10:00:00Z"));
		assertThat(tasksOf("Vera Vesela")).as("fourteen days after the reminder, and not after the letter")
				.containsExactly("reminder 2027-12-02");
	}

	/**
	 * THE WINDOW SHOWS THE LETTER AFTER THE ADDRESS AS THE LAST SENDING OF A REMINDER (tačka i), and the refusal of a
	 * second sending (e) reads the same key the window showed: a window that showed „nikad” is refused after the letter,
	 * a window that showed the letter sends, and the word of the letter after the address is no word the route accepts.
	 */
	@Test
	void theWindowOfTheReminderShowsTheLetterAfterTheAddressAndTheRefusalOfASecondSendingReadsTheSameKey() throws Exception {
		long vera = competitor(null, "Vera", "Vesela");
		long veraAccount = account("vera-pisma@primer.rs", vera, "2027-11-10 09:00:00+00", true, true, "sr");
		ids.put("vera", vera);

		clock.moveTo(Instant.parse("2027-11-11T10:00:00Z"));
		afterTheAddress.sendTo(veraAccount);

		long theLetter = newest(veraAccount);
		JsonNode shown = row(rosterFor(), "Vera Vesela").path("lastSent").path("reminder");

		assertThat(shown.path("id").asLong()).isEqualTo(theLetter);
		assertThat(shown.path("at").asString()).isEqualTo("2027-11-11T10:00:00Z");
		assertThat(shown.path("afterTheAddress").asBoolean()).isTrue();
		assertThat(row(rosterFor(), "Vera Vesela").path("lastSent").has("afterTheAddress")).isFalse();
		assertThat(row(rosterFor(), "Sara Sveza").path("lastSent").has("reminder")).as("another man's").isFalse();

		MockHttpServletResponse stale = send(THE_SUPERADMIN, "vera", "reminder", null);

		assertThat(stale.getStatus()).as("a window that showed „nikad”").isEqualTo(409);
		assertThat(stale.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.A_NEWER_ONE_WENT + "\"}");
		assertThat(send(THE_SUPERADMIN, "vera", "afterTheAddress", theLetter).getStatus())
				.as("the word is the table's and not a letter of the column").isEqualTo(400);
		assertThat(remembered(veraAccount)).hasSize(1);

		assertThat(send(THE_SUPERADMIN, "vera", "reminder", theLetter).getStatus()).isEqualTo(200);
		assertThat(remembered(veraAccount)).containsExactly("afterTheAddress 2027-11-11T10:00:00Z",
				"reminder 2027-11-11T10:00:00Z");

		JsonNode now = row(rosterFor(), "Vera Vesela").path("lastSent").path("reminder");

		assertThat(now.path("id").asLong()).as("the newer of the two").isEqualTo(newest(veraAccount));
		assertThat(now.has("afterTheAddress")).as("and it is a reminder").isFalse();
	}

	/**
	 * THE NEWER OF THE TWO IS THE ONE THE WINDOW SHOWS, whichever it is: a reminder older than the letter after the
	 * address (no route writes that order, but the table allows it and the window must not depend on it) gives way to
	 * the letter, and a letter older than a reminder gives way to the reminder (the test above).
	 */
	@Test
	void aReminderOlderThanTheLetterAfterTheAddressGivesWayToTheLetterInTheWindow() throws Exception {
		long vera = competitor(null, "Vera", "Vesela");
		long veraAccount = account("vera-pisma@primer.rs", vera, "2027-11-10 09:00:00+00", true, true, "sr");

		db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, 'reminder', timestamptz '2027-11-11 10:00:00+00')")
				.param(veraAccount).update();
		db.sql("insert into letter_sent (account_id, kind, sent_at)"
						+ " values (?, 'afterTheAddress', timestamptz '2027-11-12 10:00:00+00')")
				.param(veraAccount).update();

		JsonNode shown = row(rosterFor(), "Vera Vesela").path("lastSent").path("reminder");

		assertThat(shown.path("id").asLong()).isEqualTo(newest(veraAccount));
		assertThat(shown.path("at").asString()).isEqualTo("2027-11-12T10:00:00Z");
		assertThat(shown.path("afterTheAddress").asBoolean()).isTrue();
	}

	/**
	 * „PISMO „BALANS POKRIVA” (BEZ PODATAKA ZA UPLATU) SE NE RAČUNA KAO SLANJE PODSETNIKA, NI ZA PROZOR NI ZA ROK” (owner,
	 * 21.12.2026, tačka l), asked of the column Akcije: a man whose balance reaches the whole fee has no reminder to be
	 * sent, the route refuses it as one the row no longer offers, and no sending is written under any word.
	 */
	@Test
	void aManWhoseBalanceCoversTheFeeHasNoReminderToBeSentAndNothingIsWritten() throws Exception {
		long ana = competitor(null, "Ana", "Pokrivena");
		long anaAccount = account("ana-pisma@primer.rs", ana, "2027-11-10 09:00:00+00", true, true, "sr");
		ids.put("ana", ana);

		db.sql("update price_row set eur = 5, rsd = 600 where kind = 'period' and day_from <= ? and day_to >= ?")
				.params("11-26", "11-26").update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, referred_competitor_id, occurred_at,"
						+ " recorded_by, recorded_by_name) values (?, 600, 'RSD', 'referral', ?, ?,"
						+ " (select id from account where email = ?), 'Blagajnik Probni')")
				.params(ana, ids.get("tara"), Timestamp.from(TODAY.minusSeconds(86_400)), THE_SUPERADMIN).update();

		/* THE ROW, THE WORK LIST AND THE ROUTE ARE ONE ANSWER (tačka m): sixteen days after registering, confirmed and
		   never written to, Ana would be in the list as a reminder and her row would offer the envelope, were it not for
		   her balance. */
		JsonNode ana16 = row(rosterFor(), "Ana Pokrivena");

		assertThat(ana16.has("letter")).as("the row offers no envelope to a man who owes nothing").isFalse();
		assertThat(tasksOf("Ana Pokrivena")).as("and the work list holds no reminder for him").isEmpty();

		MockHttpServletResponse refused = send(THE_SUPERADMIN, "ana", "reminder", null);

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");
		assertThat(remembered(anaAccount)).isEmpty();

		/* (m) IS HELD BY TWO REFUSALS TOGETHER, so the route is asked that it never reached for the letter at all (review of
		   PR 949, round 4, N1): were the route not to pass the balance on, the letter's own refusal would still stand. */
		verify(afterTheAddress, never()).remind(anyLong());

		afterTheAddress.sendTo(anaAccount);
		assertThat(remembered(anaAccount)).as("and not written after the address either").isEmpty();
		verify(postman, times(1)).send(any(Said.class), eq("ana-pisma@primer.rs"));
	}

	/**
	 * A MAN WHOSE BALANCE COVERS ONLY PART OF THE FEE IS STILL ASKED FOR THE REST (tačka m, the other side of the line):
	 * the row offers the envelope, the work list holds the reminder and the route sends it, all three off the one
	 * {@code WhichLetter}. Mira has the same registration day as Ana and 599 of the 600, one dinar short.
	 */
	@Test
	void aManWhoseBalanceCoversOnlyPartOfTheFeeIsOfferedTheReminderByTheRowTheListAndTheRoute() throws Exception {
		long mira = competitor(null, "Mira", "Delimicna");
		long miraAccount = account("mira-pisma@primer.rs", mira, "2027-11-10 09:00:00+00", true, true, "sr");
		ids.put("mira", mira);

		db.sql("update price_row set eur = 5, rsd = 600 where kind = 'period' and day_from <= ? and day_to >= ?")
				.params("11-26", "11-26").update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, referred_competitor_id, occurred_at,"
						+ " recorded_by, recorded_by_name) values (?, 599, 'RSD', 'referral', ?, ?,"
						+ " (select id from account where email = ?), 'Blagajnik Probni')")
				.params(mira, ids.get("tara"), Timestamp.from(TODAY.minusSeconds(86_400)), THE_SUPERADMIN).update();

		assertThat(row(rosterFor(), "Mira Delimicna").path("letter").asString()).isEqualTo("reminder");
		assertThat(tasksOf("Mira Delimicna")).containsExactly("reminder 2027-11-17");
		assertThat(send(THE_SUPERADMIN, "mira", "reminder", null).getStatus()).isEqualTo(200);
		assertThat(remembered(miraAccount)).hasSize(1);
	}

	/**
	 * THE LETTER ASKS ONCE MORE WHETHER IT HAS ANYTHING TO SEND, and a route that was told „no” by it gives the claim
	 * back and answers as it would have answered the row: the second question is the safety of the first, and since
	 * (m) the row and the route no longer reach it for a man whose balance covers the fee, so it is asked here by a
	 * letter that answers „nothing to send” for a man the row offers the envelope.
	 */
	@Test
	void aLetterThatFindsNothingToSendIsRefusedAsOneTheRowDoesNotOfferAndLeavesNothingBehind() throws Exception {
		long mira = competitor(null, "Mira", "Delimicna");
		long miraAccount = account("mira-pisma@primer.rs", mira, "2027-11-10 09:00:00+00", true, true, "sr");
		ids.put("mira", mira);

		doReturn(false).when(afterTheAddress).remind(anyLong());

		MockHttpServletResponse refused = send(THE_SUPERADMIN, "mira", "reminder", null);

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");
		assertThat(remembered(miraAccount)).isEmpty();
		verify(postman, never()).send(any(Said.class), eq("mira-pisma@primer.rs"));
	}

	/** A NEW LINK TO CONFIRM: seven days from the sending in the row and in the letter, and the row leaves the list. */
	@Test
	void aNewLinkToConfirmEndsSevenDaysFromTheSendingAndTheRegistrationLeavesTheWorkList() throws Exception {
		assertThat(tasksOf("Uros Uzalud")).containsExactly("unconfirmed 2027-11-17");
		assertThat(send(THE_SUPERADMIN, "uros", "confirmation", null).getStatus()).isEqualTo(200);

		ArgumentCaptor<Said> letter = ArgumentCaptor.forClass(Said.class);

		verify(postman, times(1)).send(letter.capture(), eq("uros-pisma@primer.rs"));
		assertThat(letter.getValue().subject()).isEqualTo("Potvrdi svoju adresu");
		assertThat(letter.getValue().body()).contains("Link važi do 03.12.2027. 11:00.");
		assertThat(db.sql("select max(expires_at) from email_verification_token where account_id = ?")
				.param(ids.get("urosAccount")).query(Timestamp.class).single().toInstant())
				.isEqualTo(TODAY.plus(Duration.ofDays(7)));
		assertThat(remembered(ids.get("urosAccount"))).containsExactly("confirmation " + TODAY);
		assertThat(tasksOf("Uros Uzalud")).isEmpty();
	}

	/**
	 * THE LETTER AFTER THE ADDRESS IS NOT A LETTER THAT SENT A RESET BEFORE IT (review of PR 949, round 3, S1): the
	 * window of a reset has not seen it, and the newest letter the server asks the window about is of the kinds the
	 * window shows. A member who got the letter after his address was confirmed is sent a reset by a window that shows
	 * „nikad”, and is not refused as one that missed a newer sending.
	 */
	@Test
	void aResetIsNotRefusedBecauseTheLetterAfterTheAddressWentBefore() throws Exception {
		db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, 'afterTheAddress', ?)")
				.params(ids.get("radeAccount"), Timestamp.from(TODAY.minusSeconds(3_600))).update();

		assertThat(send(THE_SUPERADMIN, "rade", "newPassword", null).getStatus()).isEqualTo(200);
		assertThat(remembered(ids.get("radeAccount"))).hasSize(2).last().isEqualTo("newPassword " + TODAY);
	}

	/** THE RESET: the letter a member asking for it gets, an hour's link, remembered as such. */
	@Test
	void aResetIsTheLetterOfAForgottenPasswordWithItsHour() throws Exception {
		assertThat(send(THE_SUPERADMIN, "rade", "newPassword", null).getStatus()).isEqualTo(200);

		ArgumentCaptor<Said> letter = ArgumentCaptor.forClass(Said.class);

		verify(postman, times(1)).send(letter.capture(), eq("rade-pisma@primer.rs"));
		assertThat(letter.getValue().body()).startsWith("Stigao nam je zahtev da postavite novu lozinku");
		assertThat(db.sql("select expires_at from password_reset_token where account_id = ?")
				.param(ids.get("radeAccount")).query(Timestamp.class).single().toInstant())
				.isEqualTo(TODAY.plus(Duration.ofHours(1)));
		assertThat(remembered(ids.get("radeAccount"))).containsExactly("newPassword " + TODAY);
	}

	/**
	 * EVERY LETTER THE ROW DOES NOT OFFER IS REFUSED, and asked of a man to whom another one is offered: a member with a
	 * number gets no reminder, a payment that waits holds the reminder, an address not confirmed gets no reset, a
	 * confirmed one no link, an account with no password neither, a man with no account nothing. None sends.
	 */
	@Test
	void aLetterTheRowDoesNotOfferIsRefusedAndNothingGoes() throws Exception {
		for (List<String> refused : List.of(List.of("dara", "reminder"), List.of("milica", "reminder"),
				List.of("uros", "newPassword"), List.of("sara", "confirmation"), List.of("bez", "newPassword"),
				List.of("bez", "confirmation"), List.of("nada", "reminder"))) {
			MockHttpServletResponse answer = send(THE_SUPERADMIN, refused.get(0), refused.get(1), null);

			assertThat(answer.getStatus()).as(refused.toString()).isEqualTo(409);
			assertThat(answer.getContentAsString(StandardCharsets.UTF_8)).as(refused.toString())
					.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");
		}

		/* A MAN WHO HOLDS THE SEASON ON SALE IS REFUSED BEFORE ANY CLAIM, even by a window that is stale: the answer is
		   „not this letter” and not „a newer one went”, which a route that asked the letter itself and not the row would
		   say. */
		MockHttpServletResponse stale = send(THE_SUPERADMIN, "dara", "reminder", 999999L);

		assertThat(stale.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");

		assertThat(send(THE_SUPERADMIN, "sara", "invitation", null).getStatus()).as("the invitation's own route")
				.isEqualTo(400);

		/* A man who holds the season on sale with no number is refused by the row's rule, the same as one with a number. */
		MockHttpServletResponse nothingToAsk = send(THE_SUPERADMIN, "petra", "reminder", null);

		assertThat(nothingToAsk.getStatus()).isEqualTo(409);
		assertThat(nothingToAsk.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");
		assertThat(http.perform(post("/api/roster/999999999/letter").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(THE_SUPERADMIN).secret()))
						.contentType(MediaType.APPLICATION_JSON).content("{\"kind\": \"reminder\"}"))
				.andReturn().getResponse().getStatus()).as("nobody").isEqualTo(404);
		verify(postman, never()).send(any(Said.class), anyString());
		verify(postman, never()).sendWith(any(Said.class), anyString(), any());
		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single()).isZero();
	}

	/**
	 * A REMINDER THE ROW OFFERS AND THE LETTER HAS NOTHING FOR: a fee of nought (owner, 24.10.2026: nothing is sent for it).
	 * Refused as not this letter, the claim taken back so nothing is remembered, and nothing goes.
	 */
	@Test
	void aReminderForAFeeOfNoughtIsRefusedAndTheClaimIsTakenBack() throws Exception {
		db.sql("update price_row set eur = 0, rsd = 0 where kind = 'period'").update();

		MockHttpServletResponse nothingToAsk = send(THE_SUPERADMIN, "sara", "reminder", null);

		assertThat(nothingToAsk.getStatus()).isEqualTo(409);
		assertThat(nothingToAsk.getContentAsString(StandardCharsets.UTF_8))
				.isEqualTo("{\"reason\":\"" + RosterLetterApi.NOT_THIS_LETTER + "\"}");
		verify(postman, never()).send(any(Said.class), anyString());
		verify(postman, never()).sendWith(any(Said.class), anyString(), any());
		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single()).isZero();
	}

	/**
	 * „NEUSPELO SLANJE PISMA … NE PIŠE „POSLATO” PRE ODGOVORA SERVERA, I NEUSPEH NE POMERA ROK PODSETNIKA” (the plan
	 * of 20.12.2026): a relay that refuses leaves no sending remembered and no link written, and the reminder is still
	 * due.
	 */
	@Test
	void aLetterTheRelayRefusedLeavesNothingBehind() throws Exception {
		doThrow(new MailSendException("the relay is not there")).when(postman).send(any(Said.class), anyString());
		doThrow(new MailSendException("the relay is not there")).when(postman)
				.sendWith(any(Said.class), anyString(), any());

		for (List<String> asked : List.of(List.of("sara", "reminder"), List.of("uros", "confirmation"),
				List.of("rade", "newPassword"))) {
			MockHttpServletResponse answer = send(THE_SUPERADMIN, asked.get(0), asked.get(1), null);

			assertThat(answer.getStatus()).as(asked.toString()).isEqualTo(503);
			assertThat(answer.getContentAsString(StandardCharsets.UTF_8))
					.isEqualTo("{\"reason\":\"" + RosterLetterApi.THE_POST_DID_NOT_TAKE_IT + "\"}");
		}

		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single()).isZero();
		assertThat(db.sql("select count(*) from email_verification_token where account_id = ?")
				.param(ids.get("urosAccount")).query(Long.class).single()).as("only the link he had").isOne();
		assertThat(db.sql("select count(*) from password_reset_token where account_id = ?")
				.param(ids.get("radeAccount")).query(Long.class).single()).isZero();
		assertThat(tasksOf("Sara Sveza")).containsExactly("reminder 2027-11-24");
	}

	/** Which letter each row offers, and the reset: the one rule the route asks ({@link WhichLetter}). */
	@Test
	void eachRowOffersTheLetterTheRouteSends() throws Exception {
		JsonNode roster = rosterFor();

		assertThat(row(roster, "Sara Sveza").path("letter").asString()).isEqualTo("reminder");
		assertThat(row(roster, "Tara Tek").path("letter").asString()).isEqualTo("reminder");
		assertThat(row(roster, "Uros Uzalud").path("letter").asString()).isEqualTo("confirmation");
		assertThat(row(roster, "Bez Lozinke").path("letter").asString()).isEqualTo("invitation");
		assertThat(row(roster, "Rade Renic").path("letter").asString()).as("a former member with a number")
				.isEqualTo("reminder");
		assertThat(row(roster, "Hana Hrvat").path("letter").asString()).isEqualTo("reminder");
		assertThat(row(roster, "Dara Dobra").has("letter")).as("holds the season on sale").isFalse();
		assertThat(row(roster, "Milica Tasic").has("letter")).isFalse();
		assertThat(row(roster, "Nada Nalogic").has("letter")).isFalse();
		assertThat(row(roster, "Ivo Bezbroja").has("letter")).as("no password and no number").isFalse();
		assertThat(row(roster, "Sara Sveza").path("mayReset").asBoolean()).isTrue();
		assertThat(row(roster, "Rade Renic").path("mayReset").asBoolean()).isTrue();
		assertThat(row(roster, "Uros Uzalud").path("mayReset").asBoolean()).isFalse();
		assertThat(row(roster, "Bez Lozinke").path("mayReset").asBoolean()).isFalse();
		assertThat(row(roster, "Nada Nalogic").path("mayReset").asBoolean()).isFalse();
	}

	/** OF TWO SENDINGS OF ONE KIND the window shows the newer, and the work list counts from it. */
	@Test
	void ofTwoRemindersTheWindowShowsTheNewer() throws Exception {
		long nada = competitor(null, "Nada", "Dva");
		long nadaAccount = account("nada-dva@primer.rs", nada, "2027-11-01 09:00:00+00", true, true, "sr");

		db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, 'reminder', timestamptz '2027-11-05 10:00:00+00')")
				.param(nadaAccount).update();
		db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, 'reminder', timestamptz '2027-11-09 10:00:00+00')")
				.param(nadaAccount).update();

		JsonNode shown = row(rosterFor(), "Nada Dva").path("lastSent").path("reminder");

		assertThat(shown.path("id").asLong()).isEqualTo(newest(nadaAccount));
		assertThat(shown.path("at").asString()).isEqualTo("2027-11-09T10:00:00Z");
	}

	private MockHttpServletResponse send(String asking, String who, String kind, Long lastSent) throws Exception {
		return http.perform(post("/api/roster/" + ids.get(who) + "/letter").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(asking).secret()))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"kind\": \"" + kind + "\", \"lastSent\": " + lastSent + "}"))
				.andReturn().getResponse();
	}

	/** Every sending remembered for this account, as „kind moment”, oldest first. */
	private List<String> remembered(long account) {
		return db.sql("select kind, sent_at from letter_sent where account_id = ? order by id").param(account)
				.query((row, i) -> row.getString(1) + " " + row.getTimestamp(2).toInstant()).list();
	}

	private long newest(long account) {
		return db.sql("select max(id) from letter_sent where account_id = ?").param(account).query(Long.class).single();
	}

	private JsonNode rosterFor() throws Exception {
		var response = http.perform(get("/api/roster")
				.cookie(new Cookie(SessionCookie.NAME, sessions.get(THE_SUPERADMIN).secret()))).andReturn().getResponse();

		assertThat(response.getStatus()).isEqualTo(200);

		return new ObjectMapper().readTree(response.getContentAsString(StandardCharsets.UTF_8));
	}

	private List<String> tasksOf(String name) throws Exception {
		return StreamSupport.stream(row(rosterFor(), name).path("tasks").spliterator(), false)
				.map(task -> task.path("kind").asString() + " " + task.path("since").asString()).toList();
	}

	private static JsonNode row(JsonNode roster, String name) {
		return StreamSupport.stream(roster.path("competitors").spliterator(), false)
				.filter(one -> (one.path("firstName").asString() + " " + one.path("lastName").asString()).equals(name))
				.findFirst().orElseThrow(() -> new AssertionError("no " + name + " on the list"));
	}

	private long competitor(String number, String first, String last) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'F', date '1990-05-05',"
						/* A TOWN IN SERBIA, so the reminder is the letter with the slip and its code (B). */
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027,"
						+ " substr(md5(random()::text), 1, 16), '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, last)
				.query(Long.class).single();
	}

	private long account(String email, long competitor, String created, boolean confirmed, boolean password,
			String language) {
		return db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, created_at,"
						+ " email_confirmed_at, password_hash, mail_language)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = 'competitor'), ?,"
						+ " ?::timestamptz, case when ? then timestamptz '2026-12-01 10:00:00+00' end,"
						+ " case when ? then '{bcrypt}probni' end, ?) returning id")
				.params(email, competitor, created, confirmed, password, language).query(Long.class).single();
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
