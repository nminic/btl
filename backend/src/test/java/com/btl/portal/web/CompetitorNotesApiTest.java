package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * {@link CompetitorNotesApi}: NOTES ARE WRITTEN, CHANGED, DELETED AND READ BY THE ADMINISTRATOR.
 *
 * <p>Every fact has its other value beside it: a note of somebody else stands first in the table, two administrators have
 * two names, the day a note was written, the day it was changed and the day of the case are three days, and the member who
 * has none is a row of the screen like the ones who have.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class CompetitorNotesApiTest {

	private static final String SAVA = "sava-beleske@primer.rs";

	private static final String IVA = "iva-beleske@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi-beleske@primer.rs";

	private static final String A_COMPETITOR = "takmicar-beleske@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private long treci;

	private long rade;

	private long olga;

	private long unnumbered;

	private long history;

	private long tudja;

	@BeforeEach
	void fourPeopleAndTwoAdministrators() {
		treci = competitor("000971", "Treci");
		rade = competitor("000972", "Rade");
		olga = competitor("000973", "Olga");
		unnumbered = competitor(null, "Prijava");
		history = competitor(null, "Istorija");
		tudja = note(treci, "Tudja beleska.", "2026-01-05 11:00:00+00");

		account(SAVA, "Sava", "superadmin", null);
		account(IVA, "Iva", "superadmin", null);
		account(OVER_THE_MEMBERS, "Mila", "moderator", null);
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " values ((select id from account where email = ?), 'entity:members')").param(OVER_THE_MEMBERS).update();
		account(A_COMPETITOR, "Prijava", "competitor", unnumbered);
	}

	/** The moderator over the members reads the roster and none of this, and neither does anybody below him. */
	@Test
	void theDoorIsTheAdministratorsOnEveryAddress() throws Exception {
		List<String[]> all = List.of(new String[] {"GET", "/api/roster/notes"}, new String[] {"GET", "/api/panel/notes"},
				new String[] {"GET", "/api/roster/" + treci + "/notes"}, new String[] {"POST", "/api/roster/" + treci + "/notes"},
				new String[] {"PUT", "/api/roster/" + treci + "/notes/" + tudja},
				new String[] {"DELETE", "/api/roster/" + treci + "/notes/" + tudja + "/1"});

		for (String[] one : all) {
			String what = one[0] + " " + one[1];
			String body = "{\"body\":\"Uljez.\",\"revision\":1}";

			assertThat(ask(null, one[0], one[1], body).getStatus()).as(what).isEqualTo(401);
			assertThat(ask(A_COMPETITOR, one[0], one[1], body).getStatus()).as(what).isEqualTo(404);
			assertThat(ask(OVER_THE_MEMBERS, one[0], one[1], body).getStatus()).as(what).isEqualTo(404);
		}

		assertThat(ask(OVER_THE_MEMBERS, "GET", "/api/roster", "").getStatus()).as("he reads the roster").isEqualTo(200);
		assertThat(bodiesOf(treci)).as("nobody of them wrote, changed or deleted a thing").containsExactly("Tudja beleska.");
	}

	@Test
	void aNoteIsWrittenWithItsDayAndWhoWroteIt() throws Exception {
		MockHttpServletResponse answer = ask(IVA, "POST", "/api/roster/" + rade + "/notes",
				"{\"body\":\"  Prijavio je trku\\nkoju nije završio. <b>https://primer.rs</b>  \"}");
		JsonNode one = read(answer).path("notes").get(0);
		Instant at = db.sql("select written_at from competitor_note where competitor_id = ?").param(rade)
				.query(Timestamp.class).single().toInstant();

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(read(answer).path("notes")).hasSize(1);
		assertThat(one.path("body").asString()).isEqualTo("Prijavio je trku\nkoju nije završio. <b>https://primer.rs</b>");
		assertThat(one.path("revision").asInt()).isEqualTo(1);
		assertThat(one.path("writtenBy").asString()).isEqualTo("Iva Uprava");
		assertThat(one.path("writtenOn").asString()).isEqualTo(at.atZone(SeasonClock.ZONE).toLocalDate().toString());
		assertThat(at).isBetween(Instant.now().minusSeconds(600), Instant.now());
		assertThat(one.path("editedOn").isNull()).isTrue();
		assertThat(one.path("editedBy").isNull()).isTrue();
		assertThat(db.sql("select a.email from competitor_note n join account a on a.id = n.written_by where n.competitor_id = ?")
				.param(rade).query(String.class).single()).isEqualTo(IVA);
		assertThat(ask(IVA, "GET", "/api/roster/" + rade + "/notes", "").getContentAsString()).isEqualTo(answer.getContentAsString());
		assertThat(bodiesOf(treci)).containsExactly("Tudja beleska.");
	}

	/** The newest first, his and nobody else's, a day read in the league's zone, and none for who has none. */
	@Test
	void theNotesOfOneMemberAreReadNewestFirst() throws Exception {
		note(rade, "Starija.", "2026-03-04 23:30:00+00");
		note(rade, "Najnovija.", "2026-05-01 11:00:00+00");
		note(rade, "Najstarija.", "2026-02-01 11:00:00+00");

		JsonNode notes = read(ask(SAVA, "GET", "/api/roster/" + rade + "/notes", "")).path("notes");

		assertThat(StreamSupport.stream(notes.spliterator(), false).map(one -> one.path("body").asString()).toList())
				.containsExactly("Najnovija.", "Starija.", "Najstarija.");
		assertThat(notes.get(1).path("writtenOn").asString()).isEqualTo("2026-03-05");
		assertThat(bodiesOf(olga)).isEmpty();
	}

	/** Changed by the other administrator: the words and the change are his, the writing stays whose it was. */
	@Test
	void aNoteIsChangedAndSaysByWhomAndWhen() throws Exception {
		long his = note(rade, "Prvo.", "2026-02-01 11:00:00+00");
		long beside = note(rade, "Pored nje.", "2026-01-01 11:00:00+00");
		MockHttpServletResponse answer = change(IVA, rade, his, " Drugo. ", 1);
		JsonNode one = read(answer).path("notes").get(0);
		Instant at = db.sql("select edited_at from competitor_note where id = ?").param(his).query(Timestamp.class).single()
				.toInstant();

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(one.path("id").asLong()).isEqualTo(his);
		assertThat(one.path("body").asString()).isEqualTo("Drugo.");
		assertThat(one.path("revision").asInt()).isEqualTo(2);
		assertThat(one.path("writtenBy").asString()).isEqualTo("Neko Raniji");
		assertThat(one.path("writtenOn").asString()).isEqualTo("2026-02-01");
		assertThat(one.path("editedBy").asString()).isEqualTo("Iva Uprava");
		assertThat(one.path("editedOn").asString()).isEqualTo(at.atZone(SeasonClock.ZONE).toLocalDate().toString());
		assertThat(at).isBetween(Instant.now().minusSeconds(600), Instant.now());
		assertThat(db.sql("select a.email from competitor_note n join account a on a.id = n.edited_by where n.id = ?")
				.param(his).query(String.class).single()).isEqualTo(IVA);
		assertThat(db.sql("select body || revision from competitor_note where id = ?").param(beside).query(String.class).single())
				.as("the other note of the same member").isEqualTo("Pored nje.1");
		assertThat(bodiesOf(treci)).containsExactly("Tudja beleska.");
	}

	/** Two windows were opened over one note, and the second to save has read what no longer stands. */
	@Test
	void aChangeOverAnOlderTextIsRefusedAndTheNewerOneStands() throws Exception {
		long his = note(rade, "Prvo.", "2026-02-01 11:00:00+00");

		assertThat(change(SAVA, rade, his, "Savino.", 1).getStatus()).isEqualTo(200);
		refused(change(IVA, rade, his, "Ivino.", 1), 409, "theNoteHasMovedOn");
		refused(ask(IVA, "DELETE", "/api/roster/" + rade + "/notes/" + his + "/1", ""), 409, "theNoteHasMovedOn");
		assertThat(bodiesOf(rade)).containsExactly("Savino.");

		assertThat(change(IVA, rade, his, "Ivino.", 2).getStatus()).isEqualTo(200);
		assertThat(bodiesOf(rade)).containsExactly("Ivino.");
	}

	@Test
	void aNoteIsDeletedByItselfAndTwiceIsOnce() throws Exception {
		long his = note(rade, "Ide.", "2026-02-01 11:00:00+00");
		note(rade, "Ostaje.", "2026-01-01 11:00:00+00");

		for (int time = 0; time < 2; time++) {
			MockHttpServletResponse answer = ask(SAVA, "DELETE", "/api/roster/" + rade + "/notes/" + his + "/1", "");

			assertThat(answer.getStatus()).isEqualTo(200);
			assertThat(read(answer).path("notes")).hasSize(1);
			assertThat(read(answer).path("notes").get(0).path("body").asString()).isEqualTo("Ostaje.");
		}

		refused(change(SAVA, rade, his, "Kasno.", 1), 409, "theNoteIsGone");
		assertThat(bodiesOf(treci)).containsExactly("Tudja beleska.");
	}

	/** The address says whose note it is, so a note of another member is not reached through this one. */
	@Test
	void aNoteIsReachedOnlyThroughItsOwnMember() throws Exception {
		refused(change(SAVA, rade, tudja, "Preko drugog.", 1), 409, "theNoteIsGone");
		assertThat(ask(SAVA, "DELETE", "/api/roster/" + rade + "/notes/" + tudja + "/1", "").getStatus()).isEqualTo(200);

		assertThat(bodiesOf(treci)).containsExactly("Tudja beleska.");
	}

	@Test
	void aTextThatIsEmptyOrTooLongIsRefusedAndTheLongestIsNot() throws Exception {
		for (String empty : List.of("{}", "{\"body\":null,\"revision\":1}", "{\"body\":\" \\n \",\"revision\":1}")) {
			refused(ask(SAVA, "POST", "/api/roster/" + rade + "/notes", empty), 400, "theFormIsNotComplete");
			refused(ask(SAVA, "PUT", "/api/roster/" + treci + "/notes/" + tudja, empty), 400, "theFormIsNotComplete");
		}

		refused(ask(SAVA, "PUT", "/api/roster/" + treci + "/notes/" + tudja, "{\"body\":\"Bez izdanja.\"}"), 400,
				"theFormIsNotComplete");
		refused(write(SAVA, rade, "š".repeat(501)), 400, "theNoteIsTooLong");
		refused(change(SAVA, treci, tudja, "š".repeat(501), 1), 400, "theNoteIsTooLong");
		assertThat(bodiesOf(rade)).isEmpty();
		assertThat(bodiesOf(treci)).containsExactly("Tudja beleska.");

		assertThat(write(SAVA, rade, " " + "š".repeat(500) + " ").getStatus()).isEqualTo(201);
		assertThat(bodiesOf(rade)).containsExactly("š".repeat(500));
	}

	/** Whoever is a row of the screen has notes, one with no number too; the history of races and a key of nobody do not. */
	@Test
	void onlyARowOfTheScreenHasNotes() throws Exception {
		assertThat(write(SAVA, unnumbered, "Bez broja.").getStatus()).isEqualTo(201);

		for (long nobody : List.of(history, 999_999_999L)) {
			assertThat(ask(SAVA, "GET", "/api/roster/" + nobody + "/notes", "").getStatus()).isEqualTo(404);
			assertThat(write(SAVA, nobody, "Nikome.").getStatus()).isEqualTo(404);
		}

		assertThat(db.sql("select body from competitor_note order by body").query(String.class).list())
				.containsExactly("Bez broja.", "Tudja beleska.");
	}

	@Test
	void theMarkOfTheRowSaysWhoHasNotesAndHowMany() throws Exception {
		note(olga, "Prva.", "2026-02-01 11:00:00+00");
		note(olga, "Druga.", "2026-02-01 11:00:00+00");

		assertThat(ask(SAVA, "GET", "/api/roster/notes", "").getContentAsString()).isEqualTo(
				"{\"competitors\":[{\"competitorId\":" + treci + ",\"notes\":1},{\"competitorId\":" + olga + ",\"notes\":2}]}");
	}

	/** The last three WRITTEN, of whoever they are: two of one member among them, the changed one not brought forward. */
	@Test
	void theFrontPageHasTheLastThreeWritten() throws Exception {
		note(rade, "Druga po redu.", "2026-03-04 23:30:00+00");
		note(olga, "Poslednja.", "2026-05-01 11:00:00+00");
		note(rade, "Treca po redu.", "2026-02-01 11:00:00+00");
		change(SAVA, treci, tudja, "Stara, izmenjena danas.", 1);

		JsonNode notes = read(ask(SAVA, "GET", "/api/panel/notes", "")).path("notes");

		assertThat(StreamSupport.stream(notes.spliterator(), false).map(one -> one.path("body").asString() + " "
				+ one.path("competitorId").asLong() + " " + one.path("memberNumber").asString() + " "
				+ one.path("firstName").asString() + " " + one.path("lastName").asString() + " "
				+ one.path("writtenOn").asString()).toList())
				.containsExactly("Poslednja. " + olga + " 000973 Olga Beleznic 2026-05-01",
						"Druga po redu. " + rade + " 000972 Rade Beleznic 2026-03-05",
						"Treca po redu. " + rade + " 000972 Rade Beleznic 2026-02-01");

		write(SAVA, unnumbered, "Bez broja.");
		JsonNode newest = read(ask(SAVA, "GET", "/api/panel/notes", "")).path("notes");
		assertThat(newest).hasSize(3);
		assertThat(newest.get(0).path("memberNumber").isNull()).isTrue();
		assertThat(newest.get(0).path("id").asLong())
				.isEqualTo(db.sql("select id from competitor_note where body = 'Bez broja.'").query(Long.class).single());
	}

	/** By the administration's own road, the one every deletion of a member takes ({@link CompetitorWriteApi}). */
	@Test
	void theNotesGoWithTheMemberWhoIsDeleted() throws Exception {
		write(SAVA, unnumbered, "Ide sa njim.");

		assertThat(ask(SAVA, "DELETE", "/api/members/unnumbered/" + unnumbered, "").getStatus()).isEqualTo(204);
		assertThat(db.sql("select body from competitor_note").query(String.class).list()).containsExactly("Tudja beleska.");
	}

	private static void refused(MockHttpServletResponse answer, int status, String reason) throws Exception {
		assertThat(answer.getStatus()).isEqualTo(status);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"" + reason + "\"}");
	}

	private MockHttpServletResponse write(String who, long competitor, String body) throws Exception {
		return ask(who, "POST", "/api/roster/" + competitor + "/notes", "{\"body\":\"" + body + "\"}");
	}

	private MockHttpServletResponse change(String who, long competitor, long note, String body, int revision) throws Exception {
		return ask(who, "PUT", "/api/roster/" + competitor + "/notes/" + note,
				"{\"body\":\"" + body + "\",\"revision\":" + revision + "}");
	}

	private MockHttpServletResponse ask(String who, String how, String where, String body) throws Exception {
		MockHttpServletRequestBuilder asking = request(HttpMethod.valueOf(how), where).with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content(body);

		return http.perform(who == null ? asking : asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(who).secret())))
				.andReturn().getResponse();
	}

	private static JsonNode read(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private List<String> bodiesOf(long competitor) {
		return db.sql("select body from competitor_note where competitor_id = ? order by id").param(competitor)
				.query(String.class).list();
	}

	private long note(long competitor, String body, String at) {
		return db.sql("insert into competitor_note (competitor_id, body, written_at, written_by_name)"
						+ " values (?, ?, ?::timestamptz, 'Neko Raniji') returning id")
				.params(competitor, body, at).query(Long.class).single();
	}

	private long competitor(String number, String first) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, 'Beleznic', 'M', date '1990-05-05',"
						+ " (select id from place where rank = 1), 2027, substr(md5(?), 1, 16), '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, first).query(Long.class).single();
	}

	private void account(String email, String first, String role, Long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values (?, 'Uprava', ?, (select id from role where code = ?), ?)")
				.params(first, email, role, competitor).update();
		sessions.put(email, ASessionOfACase.openFor(db, email, Instant.now()));
	}
}
