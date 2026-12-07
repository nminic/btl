package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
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

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHAT {@code GET /api/me} SAYS A SIGNED IN MODERATOR MAY DO, and that it says nothing new to anybody
 * else.
 *
 * <p>Owner, PDL 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima: nov inkrement
 * uvodi rutu koja prijavljenom moderatoru vraća njegova prava, pa meni i vrata Administracije rade po
 * njima." {@code MeApiTest} is about the member a caller races as; this class is about the one field the
 * answer carries for the ADMINISTRATION, so its people are accounts and roles and nobody races.
 *
 * <p><b>The settings name a superadmin by address</b>, with the very value
 * {@code SuperadminIsNamedByAnAddressTest} runs under, so the two share one application context. It is
 * here for one case: the role a request carries is the one {@link WhoIsAsking} decided, which for a
 * named address is not what the account's row says.
 */
@SpringBootTest(properties = "btl.superadmin.email=Imenovani@Primer.rs , Drugi@Primer.rs ")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class MeRightsApiTest {

	private static final String HOLDS_RESULTS_AND_EVENTS = "prvi.moderator@primer.rs";

	private static final String HOLDS_PAYMENTS_AND_LEAGUES = "drugi.moderator@primer.rs";

	private static final String HOLDS_NOTHING = "treci.moderator@primer.rs";

	private static final String HOLDS_EVERY_BOX = "cetvrti.moderator@primer.rs";

	private static final String EVERYTHING = "superadmin@primer.rs";

	private static final String A_MEMBER = "takmicar@primer.rs";

	/** A row that says moderator, at the address the settings name: the chain makes him the superadmin. */
	private static final String NAMED = "imenovani@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	/**
	 * SIX PEOPLE, AND THE TWO WHO HOLD SOMETHING HOLD WHAT THE OTHER DOES NOT.
	 *
	 * <ul>
	 * <li><b>Two moderators with two ticks each and no tick in common.</b> A lookup that named the wrong
	 * account, or nobody, hands one of them the other's pair or all four, and neither is his.</li>
	 * <li><b>The ticks are written in the order the answer must NOT come in</b> (the later code first),
	 * so an answer in the order of the table and an answer in alphabetical order are two different
	 * lists.</li>
	 * <li><b>The superadmin and the member hold a tick too</b>, which no screen would ever write for
	 * them: it is what tells „the key is absent because his MODE is not granted" from „the key is absent
	 * because he has no rows".</li>
	 * </ul>
	 */
	@BeforeEach
	void sixPeopleWhoAreNotEachOther() {
		account(HOLDS_RESULTS_AND_EVENTS, "moderator");
		account(HOLDS_PAYMENTS_AND_LEAGUES, "moderator");
		account(HOLDS_NOTHING, "moderator");
		account(HOLDS_EVERY_BOX, "moderator");
		account(EVERYTHING, "superadmin");
		account(A_MEMBER, "competitor");
		account(NAMED, "moderator");
		db.sql("update account set email_confirmed_at = ? where email = ?")
				.params(Timestamp.from(Instant.now()), NAMED).update();

		ticked(HOLDS_RESULTS_AND_EVENTS, "queue:results", "entity:events");
		ticked(HOLDS_PAYMENTS_AND_LEAGUES, "queue:payments", "entity:leagues");
		ticked(HOLDS_EVERY_BOX, everyBoxThereIs().reversed().toArray(String[]::new));
		ticked(EVERYTHING, "queue:results");
		ticked(A_MEMBER, "queue:results");
		ticked(NAMED, "queue:results");
	}

	@Test
	void eachModeratorIsHandedHisOwnTicksAndNotTheOthers() throws Exception {
		assertThat(rightsOf(HOLDS_RESULTS_AND_EVENTS)).containsExactly("entity:events", "queue:results");
		assertThat(rightsOf(HOLDS_PAYMENTS_AND_LEAGUES)).containsExactly("entity:leagues", "queue:payments");
	}

	@Test
	void aModeratorWithNothingTickedIsHandedAnEmptyListAndNotNoAnswer() throws Exception {
		JsonNode answer = answerFor(HOLDS_NOTHING);

		assertThat(answer.has("rights")).as("the key is there for a moderator, empty or not").isTrue();
		assertThat(answer.path("rights").isArray()).isTrue();
		assertThat(answer.path("rights").size()).isZero();
	}

	/**
	 * A MODERATOR WITH EVERY BOX IS HANDED EVERY BOX, AND THAT IS STILL NOT THE SUPERADMIN.
	 *
	 * <p>The twelve are read off {@code admin_right}, the one home of what a box is called, and the answer
	 * is compared with them whole. None of them is the ENTITY of moderators: PDL P28a, owner 13.08.2026,
	 * „Ne treba ni da postoji kolona moderatori jer samo superadmin ima ta prava." So the list a moderator
	 * is handed can never name the screen of moderators, and asking that screen's own route proves the
	 * server still refuses him (ADL A8: 404, as though the address were not there).
	 */
	@Test
	void aModeratorWithEveryBoxIsHandedEveryBoxAndStillNotTheModerators() throws Exception {
		assertThat(rightsOf(HOLDS_EVERY_BOX)).containsExactlyElementsOf(everyBoxThereIs());
		assertThat(everyBoxThereIs()).hasSize(12).noneMatch(code -> code.endsWith(":moderators"));
		assertThat(asked("/api/moderators", HOLDS_EVERY_BOX).getStatus()).isEqualTo(404);
	}

	@Test
	void theSuperadminIsHandedNoListAtAllEvenWithARowTicked() throws Exception {
		assertThat(answerFor(EVERYTHING).path("role").asString()).isEqualTo("superadmin");
		assertThat(answerFor(EVERYTHING).has("rights")).isFalse();
	}

	@Test
	void aMemberIsHandedNoListAtAllEvenWithARowTicked() throws Exception {
		assertThat(answerFor(A_MEMBER).path("role").asString()).isEqualTo("competitor");
		assertThat(answerFor(A_MEMBER).has("rights")).isFalse();
	}

	/**
	 * THE ROLE IS THE ONE THE CHAIN DECIDED, AND NOT THE ONE THE ROW CARRIES.
	 *
	 * <p>His row says moderator and holds a tick; the settings name his confirmed address, so every
	 * request of his is the superadmin's (PDL P21, 14.09.2026). Read off the row, he would be handed a
	 * moderator's list beside a superadmin's role, two answers about one person.
	 */
	@Test
	void anAccountTheSettingsNameIsHandedWhatItsDecidedRoleIsHandedAndNotWhatItsRowSays() throws Exception {
		JsonNode answer = answerFor(NAMED);

		assertThat(answer.path("role").asString()).isEqualTo("superadmin");
		assertThat(answer.has("rights")).isFalse();
	}

	/** ADL A8: nobody signed in is refused by the chain, 401, and is told nothing about anybody's rights. */
	@Test
	void nobodySignedInIsRefusedAndToldNothing() throws Exception {
		MockHttpServletResponse answer = http.perform(get("/api/me")).andReturn().getResponse();

		assertThat(answer.getStatus()).isEqualTo(401);
		assertThat(answer.getContentAsString(StandardCharsets.UTF_8)).doesNotContain("queue:", "entity:");
	}

	/** Every code there is, alphabetically, as {@code admin_right} generates it. */
	private List<String> everyBoxThereIs() {
		return db.sql("select code from admin_right order by code").query(String.class).list();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = ?))")
				.params(email, role).update();

		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		sessions.put(email, session);
	}

	private void ticked(String email, String... rights) {
		for (String right : rights) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}
	}

	private MockHttpServletResponse asked(String path, String email) throws Exception {
		return http.perform(get(path).cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse();
	}

	private JsonNode answerFor(String email) throws Exception {
		MockHttpServletResponse answer = asked("/api/me", email);

		assertThat(answer.getStatus()).as("GET /api/me for %s", email).isEqualTo(200);

		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private List<String> rightsOf(String email) throws Exception {
		JsonNode answer = answerFor(email);

		assertThat(answer.path("role").asString()).isEqualTo("moderator");
		assertThat(answer.path("rights").isArray()).as("%s is handed a list", email).isTrue();

		List<String> codes = new ArrayList<>();

		for (JsonNode one : answer.path("rights")) {
			codes.add(one.asString());
		}

		return codes;
	}
}
