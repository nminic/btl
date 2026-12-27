package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE ANSWER THE BLOCK „Mejlovi” OF THE PANEL READS.
 *
 * <p>The clock stands at 22:30 by Greenwich on the ninth of June 2031, which is the TENTH in Belgrade, so a day read in any other
 * zone is another day.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class PanelMailApiTest {

	private static final Instant NOW = Instant.parse("2031-06-09T22:30:00Z");

	private static final LocalDate TODAY = LocalDate.of(2031, 6, 10);

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@MockitoBean
	private Clock clock;

	@BeforeEach
	void anEmptyCountAndFourPeople() {
		when(clock.instant()).thenReturn(NOW);
		when(clock.getZone()).thenReturn(ZoneOffset.UTC);
		db.sql("delete from mail_count").update();

		for (String role : List.of("superadmin", "moderator", "competitor")) {
			db.sql("insert into account (first_name, last_name, email, role_id) values ('Ime', 'Prezime', ?,"
					+ " (select id from role where code = ?))").params(role + "@mejlovi.rs", role).update();
		}

		db.sql("insert into account_admin_right (account_id, right_code) select a.id, r.code from account a, admin_right r"
				+ " where a.email = 'moderator@mejlovi.rs'").update();
	}

	private void counted(LocalDate day, String kind, int sent, int refused, int copies) {
		db.sql("insert into mail_count (day, kind, sent, refused, copies) values (?, ?, ?, ?, ?)")
				.params(day, kind, sent, refused, copies).update();
	}

	private MockHttpServletResponse askedBy(String role) throws Exception {
		return http.perform(get("/api/panel/mail").cookie(new Cookie(SessionCookie.NAME,
				ASessionOfACase.openForAnyDay(db, role + "@mejlovi.rs").secret()))).andReturn().getResponse();
	}

	private JsonNode answer() throws Exception {
		MockHttpServletResponse response = askedBy("superadmin");

		assertThat(response.getStatus()).isEqualTo(200);

		return new ObjectMapper().readTree(response.getContentAsString());
	}

	private static List<String> days(JsonNode answer) {
		List<String> days = new ArrayList<>();

		answer.path("days").forEach(one -> days.add(one.path("day").asString()));

		return days;
	}

	/** Nobody else has it: 401 for a stranger, and for the others the answer of an address that is not there (ADL A8). */
	@ParameterizedTest
	@ValueSource(strings = {"moderator", "competitor"})
	void nobodyButTheAdministratorHasIt(String role) throws Exception {
		assertThat(askedBy(role).getStatus()).isEqualTo(404);
		assertThat(http.perform(get("/api/panel/mail")).andReturn().getResponse().getStatus()).isEqualTo(401);
	}

	/**
	 * EACH NUMBER COMES FROM ITS OWN COLUMN AND ITS OWN DAY: every one written here is another, so no two could be exchanged. What
	 * is spent is every letter that went and one more for each blind copy, and a refused one spends nothing.
	 */
	@Test
	void aDaySaysWhatWentWhatWasRefusedAndWhatWasSpent() throws Exception {
		counted(TODAY.minusDays(1), "account", 7, 1, 0);
		counted(TODAY, "account", 11, 2, 0);
		counted(TODAY, "payment", 5, 0, 0);
		counted(TODAY, "result", 3, 6, 2);

		JsonNode answer = answer();

		assertThat(answer.path("today").asString()).isEqualTo("2031-06-10");
		assertThat(answer.path("since").asString()).isEqualTo("2031-06-09");
		assertThat(answer.path("limit").asInt()).isEqualTo(300);
		assertThat(answer.path("days").toString()).isEqualTo(
				"[{\"day\":\"2031-06-09\",\"sent\":{\"account\":7,\"payment\":0,\"result\":0},\"refused\":1,\"spent\":7},"
						+ "{\"day\":\"2031-06-10\",\"sent\":{\"account\":11,\"payment\":5,\"result\":3},\"refused\":8,\"spent\":21}]");
	}

	/** A day nothing went is answered with noughts; a day before the counting began is not answered at all. */
	@Test
	void aDayWithNothingIsThereAndADayNobodyCountedIsNot() throws Exception {
		counted(TODAY.minusDays(3), "account", 0, 0, 0);
		counted(TODAY.minusDays(1), "result", 4, 0, 4);

		JsonNode answer = answer();

		assertThat(days(answer)).containsExactly("2031-06-07", "2031-06-08", "2031-06-09", "2031-06-10");
		assertThat(answer.path("days").get(1).path("spent").asInt()).isZero();
		assertThat(answer.path("days").get(2).path("spent").asInt()).isEqualTo(8);
	}

	/** Thirty days and no more, today among them, and {@code since} still says when it all began. */
	@Test
	void itGoesThirtyDaysBackAndNoFurther() throws Exception {
		counted(TODAY.minusDays(200), "account", 9, 0, 0);
		counted(TODAY.minusDays(30), "account", 8, 0, 0);
		counted(TODAY.minusDays(29), "account", 6, 0, 0);

		JsonNode answer = answer();

		assertThat(days(answer)).hasSize(30).startsWith("2031-05-12").endsWith("2031-06-10");
		assertThat(answer.path("days").get(0).path("sent").path("account").asInt()).isEqualTo(6);
		assertThat(answer.path("since").asString()).isEqualTo("2030-11-22");
	}

	/** And a table with nothing in it is a count that begins today, not a fault. */
	@Test
	void aCountWithNoRowBeginsToday() throws Exception {
		JsonNode answer = answer();

		assertThat(days(answer)).containsExactly("2031-06-10");
		assertThat(answer.path("since").asString()).isEqualTo("2031-06-10");
	}

	/** The names the block reads a day by, off the file the portal is drawn from in its own tests, and no name more. */
	@Test
	void aDayIsAnsweredByTheNamesTheBlockReadsItBy() throws Exception {
		assertThat(Answers.fieldsOf(answer().path("days").get(0))).isEqualTo(Answers.servedFieldsUnder("panel/mail.json", "days"));
	}
}
