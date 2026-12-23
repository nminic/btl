package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.page.PageText;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * THE PROPOSED ENGLISH OF ONE SECTION, against a translator of its own on this machine ({@link ATranslatorOfItsOwn}).
 *
 * <p>No transaction of the case is open: what is asked is whether the ROUTE holds one while the service is waited on. The
 * draft has two sections of different words, the one asked about never the first, and English that is not the English
 * proposed. The context is closed behind it, for the reason {@link TheScheduledPassTranslatesTest} gives.
 */
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class PageTranslationApiTest {

	private static final String AN_EDITOR = "urednica-prevoda@primer.rs";

	private static final String OVER_THE_SPONSORS = "sponzori-prevoda@primer.rs";

	private static final String TERMS = "uslovi-koriscenja";

	private static final ATranslatorOfItsOwn SERVICE = started();

	private static ATranslatorOfItsOwn started() {
		try {
			return new ATranslatorOfItsOwn();
		} catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
	}

	@DynamicPropertySource
	static void aTranslatorThatIsOn(DynamicPropertyRegistry settings) {
		settings.add("btl.translator.key", () -> ATranslatorOfItsOwn.KEY);
		settings.add("btl.translator.region", () -> ATranslatorOfItsOwn.REGION);
		settings.add("btl.translator.address", SERVICE::address);
	}

	@AfterAll
	static void theServiceGoes() {
		SERVICE.close();
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private HikariDataSource pool;

	@Autowired
	private ObjectMapper mapper;

	private final Map<String, String> cookies = new HashMap<>();

	private long revision;

	@BeforeEach
	void aDraftOfTwoSections() throws Exception {
		SERVICE.asked.clear();
		SERVICE.status = 200;
		SERVICE.changing = text -> text;
		account(AN_EDITOR, "entity:pages");
		account(OVER_THE_SPONSORS, "entity:sponsors");
		revision = saved("Naslov druge", "Pišite na info@primer.rs ili vidite [kalendar](/kalendar).");
	}

	@AfterEach
	void nothingOfItStays() {
		db.sql("delete from page_draft").update();

		for (String email : List.of(AN_EDITOR, OVER_THE_SPONSORS)) {
			db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(email).update();
			db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)").param(email).update();
			db.sql("delete from account where email = ?").param(email).update();
		}
	}

	private void account(String email, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values ('Ime', 'Prezime', ?,"
				+ " (select id from role where code = 'moderator'), now())").param(email).update();
		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?), ?)")
				.params(email, right).update();
		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS))).update();
		cookies.put(email, session.secret());
	}

	private MockHttpServletResponse send(HttpMethod method, String address, Object body, String email) throws Exception {
		var asks = request(method, "/api/pages/" + address).with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content(mapper.writeValueAsString(body));

		if (email != null) {
			asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email)));
		}

		MockHttpServletResponse answered = http.perform(asks).andReturn().getResponse();
		answered.setCharacterEncoding("UTF-8");

		return answered;
	}

	private JsonNode answer(int status, Object body) throws Exception {
		MockHttpServletResponse answered = send(HttpMethod.POST, TERMS + "/draft/translated", body, AN_EDITOR);

		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(status);

		return mapper.readTree(answered.getContentAsString());
	}

	private long saved(String heading, String body) throws Exception {
		long standing = db.sql("select coalesce(max(d.revision), 0) from page_draft d").query(Long.class).single();
		MockHttpServletResponse kept = send(HttpMethod.PUT, TERMS + "/draft", Map.of("revision", standing, "basedOn", 1,
				"title", Map.of("sr", "Uslovi", "en", "Terms"), "sections", List.of(
						Map.of("key", "prva", "sr", Map.of("heading", "Naslov prve", "body", "Tekst prve"),
								"en", Map.of("heading", "The first", "body", "Words of the first")),
						Map.of("key", "druga", "sr", Map.of("heading", heading, "body", body),
								"en", Map.of("heading", "The second", "body", "Words of the second")))), AN_EDITOR);

		assertThat(kept.getStatus()).as(kept.getContentAsString()).isEqualTo(200);

		return mapper.readTree(kept.getContentAsString()).path("revision").asLong();
	}

	private Map<String, Object> of(String section) {
		return Map.of("revision", revision, "section", section);
	}

	@Test
	void theSectionAskedAboutIsSentAloneAndItsEnglishIsProposedAndNotKept() throws Exception {
		String before = db.sql("select content::text from page_draft").query(String.class).single();

		JsonNode proposed = answer(200, of("druga"));

		assertThat(proposed.path("section").asString()).isEqualTo("druga");
		assertThat(proposed.path("en").path("heading").asString()).isEqualTo("EN: Naslov druge");
		assertThat(proposed.path("en").path("body").asString())
				.isEqualTo("EN: Pišite na info@primer.rs ili vidite [kalendar](/kalendar).");
		assertThat(proposed.path("englishOrigin").asString()).isEqualTo(PageText.BY_A_MACHINE);
		assertThat(SERVICE.textsAsked())
				.containsExactly("Naslov druge", "Pišite na info@primer.rs ili vidite [kalendar](/kalendar).");
		assertThat(db.sql("select content::text from page_draft").query(String.class).single()).isEqualTo(before);
	}

	/** Counted while the service holds the request: a transaction of the route would be a connection in use. */
	@Test
	void nothingIsHeldWhileTheServiceIsWaitedOn() throws Exception {
		AtomicInteger inUse = new AtomicInteger(-1);
		SERVICE.whileAsked = () -> inUse.set(pool.getHikariPoolMXBean().getActiveConnections());

		answer(200, of("druga"));

		assertThat(inUse).hasValue(0);
	}

	@Test
	void whatIsBlankIsNotSentAndStaysBlank() throws Exception {
		revision = saved("", "Samo tekst");
		assertThat(answer(200, of("druga")).path("en")).isEqualTo(mapper.readTree("{\"heading\":\"\",\"body\":\"EN: Samo tekst\"}"));

		revision = saved("Samo naslov", " ");
		assertThat(answer(200, of("druga")).path("en")).isEqualTo(mapper.readTree("{\"heading\":\"EN: Samo naslov\",\"body\":\"\"}"));
		assertThat(SERVICE.textsAsked()).containsExactly("Samo tekst", "Samo naslov");
	}

	@Test
	void nothingIsSentForWhatCannotBeTranslated() throws Exception {
		assertThat(answer(400, of("treca")).path("reason").asString()).isEqualTo("thereIsNothingToTranslate");
		assertThat(answer(400, Map.of("revision", revision)).path("reason").asString()).isEqualTo("theFormIsNotComplete");
		assertThat(answer(400, Map.of("section", "druga")).path("reason").asString()).isEqualTo("theFormIsNotComplete");
		assertThat(answer(400, mapper.nullNode()).path("reason").asString()).isEqualTo("theFormIsNotComplete");

		JsonNode moved = answer(409, Map.of("revision", revision - 1, "section", "druga"));
		assertThat(moved.path("reason").asString()).isEqualTo("theDraftHasMovedOn");
		assertThat(moved.path("revision").asLong()).isEqualTo(revision);

		db.sql("delete from page_draft").update();
		assertThat(answer(409, Map.of("revision", 0, "section", "druga")).path("reason").asString()).isEqualTo("theDraftHasMovedOn");
		assertThat(SERVICE.asked).isEmpty();
	}

	@Test
	void nobodyWithoutTheRightReachesTheService() throws Exception {
		assertThat(send(HttpMethod.POST, TERMS + "/draft/translated", of("druga"), null).getStatus()).isEqualTo(401);
		assertThat(send(HttpMethod.POST, TERMS + "/draft/translated", of("druga"), OVER_THE_SPONSORS).getStatus()).isEqualTo(404);
		assertThat(send(HttpMethod.POST, "nema-strane/draft/translated", of("druga"), AN_EDITOR).getStatus()).isEqualTo(404);
		assertThat(SERVICE.asked).isEmpty();
	}

	@Test
	void aServiceThatFailsIsSaidAndNoWordOfTheDraftIsLogged(CapturedOutput log) throws Exception {
		SERVICE.status = 500;
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslatorDidNotAnswer");

		SERVICE.status = 200;
		SERVICE.answeredWithHalf.add("Naslov druge");
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslatorDidNotAnswer");
		SERVICE.answeredWithHalf.clear();

		SERVICE.changing = text -> text.replace("/kalendar)", "/calendar)");
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslationCannotBeUsed");

		assertThat(log.getAll()).doesNotContain("Naslov druge", "info@primer.rs");
	}

	/** The longest section that can be saved goes in one request, in every language the service is asked for. */
	@Test
	void theLongestSectionFitsInOneRequest() {
		assertThat((PageWriteApi.A_HEADING_AT_MOST + PageWriteApi.A_SECTION_AT_MOST) * Translator.INTO.size())
				.isLessThanOrEqualTo(Translator.AT_MOST_IN_ONE_REQUEST);
	}
}
