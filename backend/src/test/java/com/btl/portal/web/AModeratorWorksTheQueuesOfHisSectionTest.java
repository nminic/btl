package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.db.TheQueuesOfTheSchema;
import com.btl.portal.domain.account.SessionLife;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * WHAT WAITS IN A SECTION IS WORKED BY WHOEVER HOLDS THAT SECTION AND BY NOBODY ELSE (owner, 26.12.2026, PDL,
 * „Moderatori treba da imaju pune pristupe gornjim sekcijama”; V139).
 *
 * <p>The half of the rights {@code RightsAtTheDoorTest} cannot sweep, because on these routes the privilege is decided
 * by the row. One moderator per right the matrix holds, each holding that one alone, and one row waiting in every tab
 * the schema names a section for; both lists are read off the schema.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class AModeratorWorksTheQueuesOfHisSectionTest {

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper json;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	/** The row waiting in each tab. */
	private final Map<String, Long> rows = new TreeMap<>();

	private Map<String, String> sectionOf;

	private List<String> rights;

	@BeforeEach
	void aModeratorForEveryRightAndARowInEveryTab() {
		sectionOf = TheQueuesOfTheSchema.andTheirSections(db);
		rights = db.sql("select code from admin_right order by code").query(String.class).list();

		account(THE_SUPERADMIN, "superadmin");
		rights.forEach(right -> {
			account(right, "moderator");
			db.sql("insert into account_admin_right (account_id, right_code)"
					+ " values ((select id from account where email = ?), ?)").params(emailOf(right), right).update();
		});
		sectionOf.keySet().forEach(tab -> rows.put(tab, db.sql("insert into verification (queue, subject, body)"
				+ " values (?, 'U redu ' || ?, 'Tekst') returning id").params(tab, tab).query(Long.class).single()));
	}

	@Test
	void eachIsServedTheTabsOfHisSectionAndWhoeverHasNoneIsToldThereIsNothingHere() throws Exception {
		assertThat(rights).hasSize(7);
		assertThat(sectionOf).hasSize(5);

		for (String right : rights) {
			List<String> his = sectionOf.keySet().stream().filter(tab -> sectionOf.get(tab).equals(right)).toList();
			MockHttpServletResponse answer = asked(right, get("/api/verification"));

			assertThat(answer.getStatus()).as(right).isEqualTo(his.isEmpty() ? 404 : 200);

			if (!his.isEmpty()) {
				assertThat(tabsIn(answer)).as(right).containsExactlyElementsOf(his);
			}
		}

		assertThat(tabsIn(asked(THE_SUPERADMIN, get("/api/verification")))).containsExactlyElementsOf(sectionOf.keySet());
	}

	/**
	 * THE DECISION IS SENT EMPTY, so whoever may decide is told the form is not complete and the row goes on waiting for
	 * the next one asked; whoever may not is told what somebody asking for nothing is. The payments are answered on the
	 * bank statement and not here, so whoever may see such a row is told that, and not that it is not there.
	 */
	@Test
	void eachTakesAndDecidesTheRowsOfHisSectionAndNoOther() throws Exception {
		for (Map.Entry<String, Long> row : rows.entrySet()) {
			String item = "/api/verification/" + row.getValue();

			for (String right : rights) {
				boolean his = sectionOf.get(row.getKey()).equals(right);
				boolean here = !row.getKey().equals("payments");
				String who = right + " about " + row.getKey();

				assertThat(asked(right, post(item + "/hold")).getStatus()).as("holds: " + who)
						.isEqualTo(!his ? 404 : here ? 200 : 409);
				assertThat(asked(right, post(item + "/decision").contentType(MediaType.APPLICATION_JSON).content("{}"))
						.getStatus()).as("decides: " + who).isEqualTo(!his ? 404 : here ? 400 : 409);
				assertThat(asked(right, delete(item + "/hold")).getStatus()).as("lets go: " + who)
						.isEqualTo(his ? 204 : 404);
			}
		}
	}

	/** A RIGHT TAKEN AWAY IS TAKEN AWAY FOR THE NEXT REQUEST, in the session he is already signed in with. */
	@Test
	void aSectionTakenAwayShutsItsQueueAtOnce() throws Exception {
		String right = sectionOf.get("payments");

		assertThat(asked(right, get("/api/verification")).getStatus()).isEqualTo(200);

		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)")
				.param(emailOf(right)).update();

		assertThat(asked(right, get("/api/verification")).getStatus()).isEqualTo(404);
		assertThat(asked(right, post("/api/verification/" + rows.get("payments") + "/hold")).getStatus()).isEqualTo(404);
		assertThat(asked(right, get("/api/roster")).getStatus()).isEqualTo(404);
	}

	private static String emailOf(String who) {
		return who.contains("@") ? who : who.replace(':', '-') + "@primer.rs";
	}

	private void account(String who, String role) {
		String email = emailOf(who);
		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Probni', 'Probic', ?, (select id from role where code = ?))").params(email, role).update();

		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();
		db.sql("insert into account_session (token_hash, account_id, created_at, last_used_at, expires_at)"
						+ " values (?, (select id from account where email = ?), ?, ?, ?)")
				.params(session.hash(), email, Timestamp.from(now), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS))).update();
		sessions.put(email, session);
	}

	private MockHttpServletResponse asked(String who, MockHttpServletRequestBuilder asking) throws Exception {
		return http.perform(asking.with(csrf()).cookie(new Cookie(SessionCookie.NAME, sessions.get(emailOf(who)).secret())))
				.andReturn().getResponse();
	}

	private List<String> tabsIn(MockHttpServletResponse answer) throws Exception {
		JsonNode items = json.readTree(answer.getContentAsString());

		return StreamSupport.stream((items.isArray() ? items : items.path("items")).spliterator(), false)
				.map(item -> item.path("queue").asString()).distinct().toList();
	}
}
