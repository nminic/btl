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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * {@link RosterShirtApi}: A SHIRT OF A SEASON IS GIVEN AND TAKEN BACK, AND THE LIST OF THE SCREEN SAYS SO.
 *
 * <p>Every fact has its other value in the arrangement: Rade holds 2027 and not 2028, Olga holds both, Bivsi holds
 * nothing, and a third member already has a shirt somebody else wrote down on another day in another size, so a route
 * that read the first row it met, the wrong season or the wrong man answers with something else.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class RosterShirtApiTest {

	private static final String THE_SUPERADMIN = "superadmin-majice@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi-majice@primer.rs";

	private static final String OVER_THE_EVENTS = "moderator-dogadjaji-majice@primer.rs";

	private static final String A_COMPETITOR = "takmicar-majice@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private long treci;

	private long rade;

	private long olga;

	private long bivsi;

	private long history;

	@BeforeEach
	void membersOfTwoSeasons() {
		treci = competitor("000090", "Treci", "S");
		HeldOn.season(db, treci, 2027, "feeExempt");
		given(treci, 2027, "XS", "2027-01-05 11:00:00+00", "Neko Treci");

		rade = competitor("000091", "Rade", "M");
		HeldOn.season(db, rade, 2027, "feeExempt");
		olga = competitor("000092", "Olga", "L");
		HeldOn.season(db, olga, 2027, "feeExempt");
		HeldOn.season(db, olga, 2028, "feeExempt");
		bivsi = competitor("000093", "Bivsi", "XL");
		history = competitor(null, "Istorija", "M");

		staff(THE_SUPERADMIN, "Sava", "superadmin", null);
		staff(OVER_THE_MEMBERS, "Mila", "moderator", "entity:members");
		staff(OVER_THE_EVENTS, "Dana", "moderator", "entity:events");
		staff(A_COMPETITOR, "Obican", "competitor", null);
	}

	@Test
	void theDoorIsTheScreens() throws Exception {
		assertThat(http.perform(put("/api/roster/" + rade + "/shirt").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"season\":2027,\"given\":true}"))
				.andReturn().getResponse().getStatus()).as("a visitor").isEqualTo(401);
		assertThat(write(OVER_THE_EVENTS, rade, 2027, true).getStatus()).isEqualTo(404);
		assertThat(write(A_COMPETITOR, rade, 2027, true).getStatus()).isEqualTo(404);
		assertThat(shirtsOf("Rade")).as("nobody of them wrote a thing").isEmpty();

		assertThat(write(OVER_THE_MEMBERS, rade, 2027, true).getStatus()).isEqualTo(200);
		assertThat(write(THE_SUPERADMIN, olga, 2027, true).getStatus()).isEqualTo(200);
		/* She holds 2027 and 2028 (review of PR 1088): the shirt of one season is not written for the later one too. */
		assertThat(shirtsOf("Olga")).as("one season, the one asked").singleElement().asString().contains("\"season\":2027");
	}

	/** What the route answers is what the list then carries: his season, his size, the day and who wrote it down. */
	@Test
	void aShirtIsWrittenDownWithItsSizeTheDayAndWhoGaveIt() throws Exception {
		given(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");

		MockHttpServletResponse answer = write(OVER_THE_MEMBERS, olga, 2028, true);
		Instant at = db.sql("select given_at from shirt_given where competitor_id = ? and season = 2028").param(olga)
				.query(Timestamp.class).single().toInstant();

		JsonNode shirt = read(answer);

		assertThat(shirt.path("season").asInt()).isEqualTo(2028);
		assertThat(shirt.path("size").asString()).isEqualTo("L");
		assertThat(shirt.path("givenBy").asString()).isEqualTo("Mila Majic");
		assertThat(at).isBetween(Instant.now().minusSeconds(600), Instant.now());
		assertThat(shirt.path("givenOn").asString())
				.isEqualTo(at.atZone(SeasonClock.ZONE).toLocalDate().toString());
		assertThat(db.sql("select given_by from shirt_given where competitor_id = ? and season = 2028").param(olga)
				.query(Long.class).single())
				.isEqualTo(db.sql("select id from account where email = ?").param(OVER_THE_MEMBERS).query(Long.class).single());

		assertThat(shirtsOf("Olga")).as("2027 was not touched").containsExactly(
				"{\"season\":2027,\"size\":\"M\",\"givenOn\":\"2027-03-04\",\"givenBy\":\"Prvi Beleznik\"}",
				shirt.toString());
		assertThat(shirtsOf("Rade")).isEmpty();
	}

	/** Oldest season first, the shirts of one man apart from another's, and a day read in the league's zone. */
	@Test
	void theListCarriesEveryShirtOfEveryMemberAndHisSizeOfToday() throws Exception {
		given(olga, 2028, "XXL", "2028-02-01 11:00:00+00", "Drugi Beleznik");
		given(olga, 2027, "M", "2027-03-04 23:30:00+00", "Prvi Beleznik");

		assertThat(shirtsOf("Olga")).containsExactly(
				"{\"season\":2027,\"size\":\"M\",\"givenOn\":\"2027-03-05\",\"givenBy\":\"Prvi Beleznik\"}",
				"{\"season\":2028,\"size\":\"XXL\",\"givenOn\":\"2028-02-01\",\"givenBy\":\"Drugi Beleznik\"}");
		assertThat(shirtsOf("Treci")).containsExactly(
				"{\"season\":2027,\"size\":\"XS\",\"givenOn\":\"2027-01-05\",\"givenBy\":\"Neko Treci\"}");
		assertThat(row("Olga").path("shirtSize").asString()).isEqualTo("L");
		assertThat(row("Treci").path("shirtSize").asString()).isEqualTo("S");
	}

	/** Owner, 24.09.2026: a member changes his size himself. What he was given does not change with it. */
	@Test
	void theSizeHeWasGivenStaysWhenHeChangesHis() throws Exception {
		write(OVER_THE_MEMBERS, rade, 2027, true);
		db.sql("update competitor set shirt_size = 'XXXL' where id = ?").param(rade).update();

		assertThat(row("Rade").path("shirts").get(0).path("size").asString()).isEqualTo("M");
		assertThat(row("Rade").path("shirtSize").asString()).isEqualTo("XXXL");
	}

	/** Two administrators at one table: the second is told what the first wrote. */
	@Test
	void theFirstWritingStands() throws Exception {
		MockHttpServletResponse again = write(OVER_THE_MEMBERS, treci, 2027, true);

		assertThat(again.getStatus()).isEqualTo(200);
		assertThat(read(again).toString()).isEqualTo(
				"{\"season\":2027,\"size\":\"XS\",\"givenOn\":\"2027-01-05\",\"givenBy\":\"Neko Treci\"}");
	}

	@Test
	void onlyAMemberOfThatSeasonIsGivenOne() throws Exception {
		for (MockHttpServletResponse answer : List.of(write(THE_SUPERADMIN, rade, 2028, true),
				write(THE_SUPERADMIN, bivsi, 2027, true))) {
			assertThat(answer.getStatus()).isEqualTo(409);
			assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"notAMemberOfTheSeason\"}");
		}

		assertThat(shirtsOf("Rade")).isEmpty();
		assertThat(shirtsOf("Bivsi")).isEmpty();
	}

	/** Taken back is one season of one man, whatever became of his membership, and twice is once. */
	@Test
	void aMistakeIsTakenBack() throws Exception {
		given(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");
		given(olga, 2028, "L", "2028-03-04 11:00:00+00", "Prvi Beleznik");
		db.sql("delete from membership where competitor_id = ? and season = 2028").param(olga).update();
		/* Another man holds the same season (review of PR 1088): taking hers back leaves his. */
		given(treci, 2028, "S", "2028-03-04 11:00:00+00", "Prvi Beleznik");

		for (int time = 0; time < 2; time++) {
			MockHttpServletResponse answer = write(OVER_THE_MEMBERS, olga, 2028, false);

			assertThat(answer.getStatus()).isEqualTo(204);
			assertThat(answer.getContentAsString()).isEmpty();
		}

		assertThat(row("Olga").path("shirts")).hasSize(1);
		assertThat(row("Olga").path("shirts").get(0).path("season").asInt()).isEqualTo(2027);
		assertThat(shirtsOf("Treci")).hasSize(2);
	}

	@Test
	void aRequestThatDoesNotSayIsRefusedAndAStrangerIsNotThere() throws Exception {
		for (String silence : List.of("{}", "{\"season\":2027}", "{\"given\":true}")) {
			MockHttpServletResponse silent = write(THE_SUPERADMIN, rade, silence);

			assertThat(silent.getStatus()).as(silence).isEqualTo(400);
			assertThat(silent.getContentAsString()).isEqualTo("{\"reason\":\"theFormIsNotComplete\"}");
		}

		assertThat(write(THE_SUPERADMIN, history, 2027, true).getStatus()).isEqualTo(404);
		assertThat(write(THE_SUPERADMIN, 999_999_999L, 2027, false).getStatus()).isEqualTo(404);
		assertThat(shirtsOf("Rade")).isEmpty();
	}

	private MockHttpServletResponse write(String email, long competitor, int season, boolean given) throws Exception {
		return write(email, competitor, "{\"season\":" + season + ",\"given\":" + given + "}");
	}

	private MockHttpServletResponse write(String email, long competitor, String body) throws Exception {
		return http.perform(put("/api/roster/" + competitor + "/shirt").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()))
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andReturn().getResponse();
	}

	private static JsonNode read(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode row(String firstName) throws Exception {
		JsonNode roster = read(http.perform(get("/api/roster")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(THE_SUPERADMIN).secret())))
				.andReturn().getResponse());

		return StreamSupport.stream(roster.path("competitors").spliterator(), false)
				.filter(one -> one.path("firstName").asString().equals(firstName)).findFirst().orElseThrow();
	}

	private List<String> shirtsOf(String firstName) throws Exception {
		return StreamSupport.stream(row(firstName).path("shirts").spliterator(), false).map(JsonNode::toString).toList();
	}

	private void given(long competitor, int season, String size, String at, String by) {
		db.sql("insert into shirt_given (competitor_id, season, size, given_at, given_by_name)"
						+ " values (?, ?, ?, ?::timestamptz, ?)")
				.params(competitor, season, size, at, by).update();
	}

	private long competitor(String number, String first, String size) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, 'Majic', 'M', date '1990-05-05',"
						+ " (select id from place where rank = 1), 2027, substr(md5(?), 1, 16), '', false, 'none', 'Otac',"
						+ " 'Ulica 1', ?, timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, first, size).query(Long.class).single();
	}

	private void staff(String email, String first, String role, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values (?, 'Majic', ?, (select id from role where code = ?))")
				.params(first, email, role).update();

		if (right != null) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)").params(email, right).update();
		}

		sessions.put(email, ASessionOfACase.openFor(db, email, Instant.now()));
	}
}
