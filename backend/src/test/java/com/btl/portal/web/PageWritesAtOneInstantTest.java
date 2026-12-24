package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * TWO WRITES OF ONE PAGE AT ONE INSTANT, FORCED: of two publications one is published, of two savings one is saved, of
 * two restorings one is kept, of two withdrawals one withdraws, and the other one is told ({@link PageWriteApi}).
 *
 * <p>Both requests are stopped at the row of the page, which this case holds, and let go together
 * ({@link AHeldTransaction}). What they write is committed, so it is taken away afterwards with the triggers of V129 off
 * for that one transaction: a published version cannot be deleted in any other way, which is what they are for.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PageWritesAtOneInstantTest {

	private static final String EDITOR = "istovremeno-strane@primer.rs";

	private static final String PAGE = "rec-predsednika";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	private ObjectMapper mapper;

	private String cookie;

	@BeforeEach
	void anEditor() {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values ('Ime', 'Prezime', ?,"
				+ " (select id from role where code = 'superadmin'), now())").param(EDITOR).update();
		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(EDITOR, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS))).update();
		cookie = session.secret();
	}

	@AfterEach
	void nothingOfItStays() {
		transaction.executeWithoutResult(one -> {
			db.sql("set local session_replication_role = replica").update();
			db.sql("delete from page_draft").update();
			db.sql("delete from page_version_section_translation where section_id in (select s.id from page_version_section s"
					+ " join page_version v on v.id = s.version_id where v.number > 1)").update();
			db.sql("delete from page_version_section where version_id in (select id from page_version where number > 1)").update();
			db.sql("delete from page_version_translation where version_id in (select id from page_version where number > 1)").update();
			db.sql("delete from page_version where number > 1").update();
		});
		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(EDITOR).update();
		db.sql("delete from account where email = ?").param(EDITOR).update();
	}

	private MockHttpServletResponse send(HttpMethod method, String address, Object body) throws Exception {
		return http.perform(request(method, "/api/pages/" + PAGE + address).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
				.content(mapper.writeValueAsString(body))).andReturn().getResponse();
	}

	private ObjectNode form(String says) throws Exception {
		JsonNode state = mapper.readTree(send(HttpMethod.GET, "/draft", "").getContentAsString());
		ObjectNode form = mapper.createObjectNode();
		form.set("revision", state.path("revision"));
		form.set("basedOn", state.path("basedOn"));
		form.set("title", state.path("title"));
		form.set("sections", state.path("sections"));
		form.path("sections").forEach(section -> ((ObjectNode) section).put("englishRead", "said"));
		((ObjectNode) form.path("sections").get(0).path("sr")).put("body", says);
		return form;
	}

	/** Sends both while the row of the page is held, lets them go together, and gives the two answers. */
	private List<MockHttpServletResponse> together(HttpMethod method, String address, Object one, Object other) throws Exception {
		try (ExecutorService threads = Executors.newFixedThreadPool(2); AHeldTransaction held = new AHeldTransaction(pool)) {
			held.db().sql("select id from static_page where slug = ? for update").param(PAGE).query(Long.class).single();

			List<Future<MockHttpServletResponse>> both = List.of(threads.submit(() -> send(method, address, one)),
					threads.submit(() -> send(method, address, other)));

			held.untilBehind(2, both);
			held.commit();

			return List.of(both.get(0).get(), both.get(1).get());
		}
	}

	private static List<Integer> statuses(List<MockHttpServletResponse> answers) {
		return answers.stream().map(MockHttpServletResponse::getStatus).sorted().toList();
	}

	@Test
	void ofTwoPublicationsOneIsPublishedAndTheOtherIsTold() throws Exception {
		JsonNode state = mapper.readTree(send(HttpMethod.PUT, "/draft", form("Jedna objava")).getContentAsString());
		ObjectNode publication = mapper.createObjectNode();
		publication.set("revision", state.path("revision"));

		List<MockHttpServletResponse> answers = together(HttpMethod.POST, "/versions", publication, publication);

		assertThat(statuses(answers)).containsExactly(200, 409);
		assertThat(answers.stream().map(PageWritesAtOneInstantTest::body)).anyMatch(one -> one.contains("theDraftHasMovedOn"));
		assertThat(db.sql("select count(*) from page_version where number > 1").query(Integer.class).single()).isOne();
	}

	@Test
	void ofTwoRestoringsOneIsKeptAndTheOtherIsTold() throws Exception {
		ObjectNode earlier = mapper.createObjectNode().put("revision", 0).put("number", 1);

		List<MockHttpServletResponse> answers = together(HttpMethod.POST, "/draft/restored", earlier, earlier);

		assertThat(statuses(answers)).containsExactly(200, 409);
		assertThat(answers.stream().map(PageWritesAtOneInstantTest::body)).anyMatch(one -> one.contains("theDraftHasMovedOn"));
	}

	/** Only one of the two withdrew it, so the name written down is the name of whoever did. */
	@Test
	void ofTwoWithdrawalsOneWithdrawsAndTheOtherFindsNothingToWithdraw() throws Exception {
		JsonNode state = mapper.readTree(send(HttpMethod.PUT, "/draft", form("Zakazana")).getContentAsString());
		ObjectNode publication = mapper.createObjectNode().put("validFrom", LocalDate.now(ZoneId.of("Europe/Belgrade")).plusDays(7).toString());
		publication.set("revision", state.path("revision"));
		assertThat(send(HttpMethod.POST, "/versions", publication).getStatus()).isEqualTo(200);

		assertThat(statuses(together(HttpMethod.DELETE, "/versions/2", "", ""))).containsExactly(204, 404);
	}

	/**
	 * A publication and a throwing away read the draft, wait for the page, and find another save on it. What was read is
	 * not what stands any more: publishing it would put before readers a text its writer never saw, and throwing it away
	 * would lose one that was just saved.
	 */
	@Test
	void aDraftSavedWhileAWriteWaitedIsNeitherPublishedNorThrownAway() throws Exception {
		for (HttpMethod method : List.of(HttpMethod.POST, HttpMethod.DELETE)) {
			long revision = mapper.readTree(send(HttpMethod.PUT, "/draft", form("Pre")).getContentAsString()).path("revision").asLong();
			boolean publishing = method == HttpMethod.POST;

			try (ExecutorService threads = Executors.newFixedThreadPool(1); AHeldTransaction held = new AHeldTransaction(pool)) {
				held.db().sql("select id from static_page where slug = ? for update").param(PAGE).query(Long.class).single();

				Future<MockHttpServletResponse> waiting = threads.submit(() -> send(method,
						publishing ? "/versions" : "/draft/" + revision, mapper.createObjectNode().put("revision", revision)));

				held.untilBehind(1, List.of(waiting));
				held.db().sql("update page_draft set revision = nextval('page_draft_revision_seq')").update();
				held.commit();

				assertThat(waiting.get().getStatus()).as("%s", method).isEqualTo(409);
				assertThat(body(waiting.get())).contains("theDraftHasMovedOn");
			}

			assertThat(db.sql("select revision from page_draft").query(Long.class).single()).isGreaterThan(revision);
		}

		assertThat(db.sql("select count(*) from page_version where number > 1").query(Integer.class).single()).isZero();
	}

	private static String body(MockHttpServletResponse answer) {
		try {
			return answer.getContentAsString();
		} catch (Exception cannot) {
			throw new IllegalStateException(cannot);
		}
	}

	@Test
	void ofTwoSavingsOneIsSavedAndTheOtherIsTold() throws Exception {
		List<MockHttpServletResponse> answers = together(HttpMethod.PUT, "/draft", form("Sa prvog"), form("Sa drugog"));

		assertThat(statuses(answers)).containsExactly(200, 409);

		String kept = answers.get(0).getStatus() == 200 ? "Sa prvog" : "Sa drugog";
		assertThat(db.sql("select content->'sections'->0->'sr'->>'body' from page_draft").query(String.class).single()).isEqualTo(kept);
	}
}
