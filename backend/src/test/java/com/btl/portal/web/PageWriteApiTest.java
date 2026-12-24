package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.page.PageDraftChecks;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * THE WRITTEN PAGES AS THEY ARE EDITED ({@link PageWriteApi}): who may, what a draft is, and which version a reader has.
 *
 * <p>The postavka keeps apart what could give the same answer from two places. Two editors with different names have the
 * right, so „who” is never the only one there is; a third moderator has the right over the SPONSORS; the page written
 * about is the terms of use, never the first and never the only one with a draft; the clock stands on 4 May 2027 at noon
 * in Belgrade and moves, so the day a thing was done is not the day it is read; and the Serbian and the English of every
 * text written here are different words.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class PageWriteApiTest {

	private static final Instant NOON = Instant.parse("2027-05-04T10:00:00Z");

	private static final String TERMS = "uslovi-koriscenja";

	private static final String PRIVACY = "politika-privatnosti";

	private static final String AN_EDITOR = "urednica-strane@primer.rs";

	private static final String ANOTHER_EDITOR = "urednik-strane@primer.rs";

	private static final String OVER_THE_SPONSORS = "sponzori-strane@primer.rs";

	private static final String A_MEMBER = "clan-strane@primer.rs";

	static final class AClockTheCaseMoves extends Clock {

		private Instant now = NOON;

		private Duration step = Duration.ZERO;

		void moveTo(Instant when) {
			now = when;
			step = Duration.ZERO;
		}

		/** From here on the clock goes on by this much every time it is read. */
		void runBy(Duration by) {
			step = by;
		}

		@Override
		public Instant instant() {
			Instant read = now;
			now = now.plus(step);
			return read;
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
			return new AClockTheCaseMoves();
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private AClockTheCaseMoves clock;

	private final Map<String, String> cookies = new HashMap<>();

	@BeforeEach
	void theDayAndThePeople() {
		clock.moveTo(NOON);
		account(AN_EDITOR, "Jelena", "Urednica", "moderator", "entity:pages");
		account(ANOTHER_EDITOR, "Marko", "Drugi", "moderator", "entity:pages");
		account(OVER_THE_SPONSORS, "Ana", "Sponzor", "moderator", "entity:sponsors");
		account(A_MEMBER, "Petar", "Clan", "competitor", null);
	}

	private void account(String email, String first, String last, String role, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values (?, ?, ?,"
						+ " (select id from role where code = ?), timestamptz '2026-09-02 10:00:00+00')")
				.params(first, last, email, role).update();

		if (right != null) {
			db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}

		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(NOON.minus(Duration.ofDays(1))), Timestamp.from(NOON),
						Timestamp.from(NOON.plus(SessionLife.LASTS)))
				.update();

		cookies.put(email, session.secret());
	}

	private MockHttpServletResponse send(HttpMethod method, String address, Object body, String email) throws Exception {
		MockHttpServletRequestBuilder asks = request(method, "/api/pages/" + address).with(csrf());

		if (body != null) {
			asks.contentType(MediaType.APPLICATION_JSON).content(body instanceof String text ? text : escaped(mapper.writeValueAsString(body)));
		}

		if (email != null) {
			asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email)));
		}

		MockHttpServletResponse answered = http.perform(asks).andReturn().getResponse();
		answered.setCharacterEncoding("UTF-8");

		return answered;
	}

	/** As a browser sends half of a pair of surrogates: written out, because UTF-8 has no bytes for it. */
	private static String escaped(String json) {
		StringBuilder all = new StringBuilder();
		json.chars().forEach(one -> all.append(one < 128 ? String.valueOf((char) one) : String.format("\\u%04x", one)));
		return all.toString();
	}

	private JsonNode answer(int status, HttpMethod method, String address, Object body, String email) throws Exception {
		MockHttpServletResponse answered = send(method, address, body, email);

		assertThat(answered.getStatus()).as("%s %s answered %s", method, address, answered.getContentAsString()).isEqualTo(status);

		return answered.getContentAsString().isEmpty() ? mapper.nullNode() : mapper.readTree(answered.getContentAsString());
	}

	private ObjectNode draftOf(String slug) throws Exception {
		return (ObjectNode) answer(200, HttpMethod.GET, slug + "/draft", null, AN_EDITOR);
	}

	/** The state as the screen would send it back by a writer who has read it all: the same fields, and nothing it was only told. */
	private ObjectNode form(JsonNode state) {
		ObjectNode form = mapper.createObjectNode();
		form.set("revision", state.path("revision"));
		form.set("basedOn", state.path("basedOn"));
		form.set("title", state.path("title").deepCopy());
		form.set("sections", state.path("sections").deepCopy());
		form.path("sections").forEach(section -> ((ObjectNode) section).put("englishRead", "said"));
		return form;
	}

	private static void write(ObjectNode form, int section, String language, String body) {
		((ObjectNode) form.path("sections").get(section).path(language)).put("body", body);
	}

	private JsonNode saved(String slug, ObjectNode form, String email) throws Exception {
		return answer(200, HttpMethod.PUT, slug + "/draft", form, email);
	}

	/** Saves a draft whose second section says this in Serbian and in English. */
	private JsonNode savedSaying(String slug, String sr, String en) throws Exception {
		ObjectNode form = form(draftOf(slug));
		write(form, 1, "sr", sr);
		write(form, 1, "en", en);
		return saved(slug, form, AN_EDITOR);
	}

	private ObjectNode publication(JsonNode state, String validFrom) {
		return mapper.createObjectNode().put("revision", state.path("revision").asLong()).put("validFrom", validFrom);
	}

	private JsonNode published(String slug, JsonNode state, String validFrom) throws Exception {
		return answer(200, HttpMethod.POST, slug + "/versions", publication(state, validFrom), AN_EDITOR);
	}

	private String whatAVisitorReads(String language) throws Exception {
		return http.perform(request(HttpMethod.GET, "/api/pages").param("lang", language)).andReturn().getResponse()
				.getContentAsString(StandardCharsets.UTF_8);
	}

	private static List<String> texts(JsonNode array) {
		List<String> all = new ArrayList<>();
		array.forEach(one -> all.add(one.asString()));
		return all;
	}

	private static List<String> texts(JsonNode array, String field) {
		List<String> all = new ArrayList<>();
		array.forEach(one -> all.add(one.path(field).asString()));
		return all;
	}

	@ParameterizedTest
	@CsvSource({"GET,standing", "GET,uslovi-koriscenja/draft", "PUT,uslovi-koriscenja/draft",
			"DELETE,uslovi-koriscenja/draft/{revision}", "POST,uslovi-koriscenja/draft/restored",
			"GET,uslovi-koriscenja/versions", "GET,uslovi-koriscenja/versions/1", "POST,uslovi-koriscenja/versions",
			"DELETE,uslovi-koriscenja/versions/1"})
	void onlySomebodyWithTheRightOverThePagesIsAnswered(String method, String address) throws Exception {
		JsonNode state = savedSaying(TERMS, "Tajna rečenica nacrta", "The secret sentence of the draft");
		String asked = address.replace("{revision}", state.path("revision").asString());
		HttpMethod verb = HttpMethod.valueOf(method);
		Object body = verb == HttpMethod.PUT || verb == HttpMethod.POST ? "{" : null;

		assertThat(send(verb, asked, body, null).getStatus()).isEqualTo(401);

		MockHttpServletResponse nowhere = send(verb, "nema-takve-strane/" + asked, body, AN_EDITOR);
		assertThat(nowhere.getStatus()).isEqualTo(404);

		for (String without : List.of(A_MEMBER, OVER_THE_SPONSORS)) {
			MockHttpServletResponse refused = send(verb, asked, body, without);

			assertThat(refused.getStatus()).as(without).isEqualTo(404);
			assertThat(refused.getContentAsString()).as("the refusal tells an address that is there from one that is not")
					.isEqualTo(nowhere.getContentAsString());
		}

		assertThat(send(verb, asked, body, AN_EDITOR).getStatus()).isNotIn(401, 404);
	}

	@ParameterizedTest
	@CsvSource({"GET,/draft", "PUT,/draft", "DELETE,/draft/1", "POST,/draft/restored", "GET,/versions", "GET,/versions/1",
			"POST,/versions", "DELETE,/versions/1"})
	void aPageThatIsNotThereIsNotFound(String method, String address) throws Exception {
		HttpMethod verb = HttpMethod.valueOf(method);

		answer(404, verb, "nema-takve-strane" + address, verb == HttpMethod.PUT || verb == HttpMethod.POST ? "{" : null, AN_EDITOR);
	}

	@Test
	void aDraftBeginsWhereTheVersionInForceStandsWithoutTheLineOfItsLastChange() throws Exception {
		JsonNode state = draftOf(TERMS);
		JsonNode version = answer(200, HttpMethod.GET, TERMS + "/versions/1", null, AN_EDITOR);
		String sr = version.path("sections").get(10).path("sr").path("body").asString();
		String en = version.path("sections").get(10).path("en").path("body").asString();

		assertThat(state.path("revision").asLong()).isZero();
		assertThat(state.path("basedOn").asInt()).isEqualTo(1);
		assertThat(state.path("latest").asInt()).isEqualTo(1);
		assertThat(state.path("savedAt").isNull() && state.path("savedBy").isNull()).isTrue();
		assertThat(state.path("title")).isEqualTo(version.path("title"));
		assertThat(sr).endsWith("Poslednja izmena: 21.11.2026.");
		assertThat(state.path("sections").get(10).path("sr").path("body").asString())
				.isEqualTo(sr.replace("Poslednja izmena: 21.11.2026.", "").stripTrailing());
		assertThat(state.path("sections").get(10).path("en").path("body").asString())
				.isEqualTo(en.replace("Last amended: 21.11.2026.", "").stripTrailing()).isNotEqualTo(en);
		assertThat(texts(state.path("datesTakenOut"), "line"))
				.containsExactly("Poslednja izmena: 21.11.2026.", "Last amended: 21.11.2026.");
		assertThat(state.path("changes")).as("that the line was taken out is said above, and nothing else changed").isEmpty();
		assertThat(state.path("refusals")).isEmpty();
		assertThat(state.path("warnings")).isEmpty();
	}

	/** Every page as the migrations left it can be drafted and published again as it stands. */
	@ParameterizedTest
	@ValueSource(strings = {"politika-privatnosti", "uslovi-koriscenja", "rec-predsednika", "pravilnik"})
	void nothingInThePagesOfTodayStopsThemFromBeingPublished(String slug) throws Exception {
		JsonNode state = draftOf(slug);

		assertThat(state.path("refusals")).isEmpty();
		assertThat(state.path("warnings")).isEmpty();
		state.path("sections").forEach(section -> List.of("sr", "en").forEach(language ->
				assertThat(section.path(language).path("body").asString().lines().filter(line -> !line.isBlank()).count())
						.as("a section as long as those that are not compared at all, by far").isLessThan(50)));
	}

	/** A title this list has and the rulebook does not would warn about nothing, and nobody would see that it does not. */
	@Test
	void everyArticleThePortalComputesIsAnArticleOfTheRulebookInForce() throws Exception {
		String all = String.join("\n", texts(mapper.readTree(whatAVisitorReads("sr")).get(3).path("sections"), "body"));

		List<String> named = new ArrayList<>(PageDraftChecks.COMPUTED);
		named.add(PageDraftChecks.MAY_CHANGE_DURING_THE_SEASON);

		for (String title : named) {
			assertThat(all).containsPattern("(?m)^### Član \\d+\\. " + Pattern.quote(title) + "$");
		}

		assertThat(PageDraftChecks.COMPUTED).isNotEmpty().doesNotHaveDuplicates();
	}

	@Test
	void aDraftIsSavedUnderTheNameOfWhoeverSavedItAndNoVisitorReadsAWordOfIt() throws Exception {
		String before = whatAVisitorReads("sr");
		String english = whatAVisitorReads("en");
		savedSaying(PRIVACY, "Nešto na drugoj strani", "Something on the other page");
		ObjectNode form = form(draftOf(TERMS));
		write(form, 1, "sr", "Prvi red\r\ndrugi\rtreći");
		write(form, 1, "en", "Tajno");
		((ObjectNode) form.path("title")).put("sr", "Uslovi\nu dva reda");
		clock.moveTo(NOON.plusSeconds(90));

		JsonNode state = saved(TERMS, form, ANOTHER_EDITOR);

		assertThat(state).isEqualTo(draftOf(TERMS));
		assertThat(state.path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(state.path("savedAt").asString()).isEqualTo("2027-05-04T10:01:30Z");
		assertThat(state.path("revision").asLong()).isPositive();
		assertThat(state.path("sections").get(1).path("sr").path("body").asString()).isEqualTo("Prvi red\ndrugi\ntreći");
		assertThat(state.path("title").path("sr").asString()).isEqualTo("Uslovi u dva reda");
		assertThat(texts(state.path("changes"), "what")).containsExactly("title", "changed");
		assertThat(whatAVisitorReads("sr")).isEqualTo(before);
		assertThat(whatAVisitorReads("en")).isEqualTo(english);

		clock.moveTo(NOON.plusSeconds(180));
		JsonNode next = saved(TERMS, form(state), AN_EDITOR);

		assertThat(next.path("savedBy").asString()).as("the last to save, not the first").isEqualTo("Jelena Urednica");
		assertThat(next.path("savedAt").asString()).isEqualTo("2027-05-04T10:03:00Z");
		assertThat(db.sql("select a.email from page_draft d join account a on a.id = d.saved_by join static_page p on p.id = d.page_id"
				+ " where p.slug = ?").param(TERMS).query(String.class).single()).isEqualTo(AN_EDITOR);
	}

	/** One editor with the page open on two devices, and two editors: the second to save is told, and nothing is lost. */
	@ParameterizedTest
	@ValueSource(strings = {AN_EDITOR, ANOTHER_EDITOR})
	void aSaveFromADraftThatHasMovedOnIsRefusedAndSaysWhereItIs(String second) throws Exception {
		ObjectNode onOneDevice = form(draftOf(TERMS));
		ObjectNode onTheOther = onOneDevice.deepCopy();
		write(onOneDevice, 1, "sr", "Sa prvog uređaja");
		write(onTheOther, 1, "sr", "Sa drugog uređaja");

		JsonNode first = saved(TERMS, onOneDevice, AN_EDITOR);
		JsonNode refused = answer(409, HttpMethod.PUT, TERMS + "/draft", onTheOther, second);

		assertThat(refused.path("reason").asString()).isEqualTo("theDraftHasMovedOn");
		assertThat(refused.path("revision")).isEqualTo(first.path("revision"));
		assertThat(refused.path("latest").asInt()).isEqualTo(1);
		assertThat(draftOf(TERMS)).isEqualTo(first);

		onTheOther.set("revision", refused.path("revision"));
		JsonNode again = saved(TERMS, onTheOther, second);

		assertThat(again.path("sections").get(1).path("sr").path("body").asString()).isEqualTo("Sa drugog uređaja");
		assertThat(again.path("revision").asLong()).isGreaterThan(first.path("revision").asLong());
	}

	@Test
	void aRevisionOfADraftThatWasPublishedIsNeverTheRevisionOfTheNextOne() throws Exception {
		JsonNode first = savedSaying(TERMS, "Prvi", "First");
		published(TERMS, first, null);
		JsonNode second = savedSaying(TERMS, "Drugi", "Second");

		assertThat(second.path("revision").asLong()).isGreaterThan(first.path("revision").asLong());
		assertThat(answer(409, HttpMethod.PUT, TERMS + "/draft", form(first), AN_EDITOR).path("latest").asInt()).isEqualTo(2);
		assertThat(answer(409, HttpMethod.POST, TERMS + "/versions", publication(first, null), AN_EDITOR).path("reason").asString())
				.isEqualTo("theDraftHasMovedOn");
		assertThat(answer(409, HttpMethod.DELETE, TERMS + "/draft/" + first.path("revision"), null, AN_EDITOR)
				.path("revision")).isEqualTo(second.path("revision"));
	}

	@Test
	void whatIsPublishedIsReadAtOnceInBothLanguagesAndTheVersionBeforeItStaysAsItWas() throws Exception {
		JsonNode one = answer(200, HttpMethod.GET, TERMS + "/versions/1", null, AN_EDITOR);
		savedSaying(PRIVACY, "Nacrt druge strane", "The draft of the other page");
		JsonNode state = savedSaying(TERMS, "Nova rečenica", "A new sentence");
		clock.moveTo(NOON.plusSeconds(3600));
		ObjectNode publication = publication(state, null).put("note", "  Ispravka u tački 2 ").put("material", true);

		JsonNode answered = answer(200, HttpMethod.POST, TERMS + "/versions", publication, ANOTHER_EDITOR);

		assertThat(answered.path("number").asInt()).isEqualTo(2);
		assertThat(answered.path("validFrom").asString()).isEqualTo("2027-05-04");
		assertThat(whatAVisitorReads("sr")).contains("Nova rečenica").doesNotContain("Poslednja izmena: 21.11.2026.")
				.doesNotContain("Nacrt druge strane").doesNotContain("Ispravka u");
		assertThat(whatAVisitorReads("en")).contains("A new sentence").doesNotContain("Nova rečenica");

		JsonNode all = answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR);
		assertThat(texts(all, "number")).containsExactly("2", "1");
		assertThat(texts(all, "standing")).containsExactly("inForce", "past");
		assertThat(all.get(0).path("publishedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(all.get(0).path("publishedAt").asString()).isEqualTo("2027-05-04T11:00:00Z");
		assertThat(all.get(0).path("note").asString()).isEqualTo("Ispravka u tački 2");
		assertThat(all.get(0).path("material").asBoolean()).isTrue();
		assertThat(all.get(1).path("validFrom").isNull() && all.get(1).path("publishedBy").isNull()).isTrue();

		JsonNode oneAfter = answer(200, HttpMethod.GET, TERMS + "/versions/1", null, AN_EDITOR);
		assertThat(oneAfter.path("sections")).isEqualTo(one.path("sections"));
		assertThat(oneAfter.path("title")).isEqualTo(one.path("title"));
		assertThat(answer(200, HttpMethod.GET, TERMS + "/versions/2", null, AN_EDITOR).path("sections"))
				.isEqualTo(state.path("sections"));

		JsonNode next = draftOf(TERMS);
		assertThat(next.path("revision").asLong()).as("the page has no draft after it was published").isZero();
		assertThat(next.path("basedOn").asInt()).isEqualTo(2);
		assertThat(next.path("changes")).isEmpty();
		assertThat(next.path("datesTakenOut")).isEmpty();
		assertThat(draftOf(PRIVACY).path("revision").asLong()).as("and the draft of the other page stands").isPositive();
	}

	@Test
	void aScheduledVersionComesIntoForceAtMidnightInBelgrade() throws Exception {
		published(TERMS, savedSaying(TERMS, "Od prvog juna", "From the first of June"), "2027-06-01");

		assertThat(whatAVisitorReads("sr")).doesNotContain("Od prvog juna");
		assertThat(draftOf(TERMS).path("sections").get(1).path("sr").path("body").asString())
				.as("a draft begins from the last version, and not from the one in force").isEqualTo("Od prvog juna");
		assertThat(texts(answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR), "standing"))
				.containsExactly("scheduled", "inForce");

		clock.moveTo(Instant.parse("2027-05-31T21:59:59Z"));
		assertThat(whatAVisitorReads("sr")).doesNotContain("Od prvog juna");

		clock.moveTo(Instant.parse("2027-05-31T22:00:00Z"));
		assertThat(whatAVisitorReads("sr")).contains("Od prvog juna");
		assertThat(texts(answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR), "standing"))
				.containsExactly("inForce", "past");
	}

	private JsonNode daysAVisitorReads() throws Exception {
		MockHttpServletResponse answered = http.perform(request(HttpMethod.GET, "/api/page-days")).andReturn().getResponse();

		assertThat(answered.getStatus()).isEqualTo(200);

		return mapper.readTree(answered.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode days(String terms, String privacy) {
		return mapper.readTree(("[{'slug':'politika-privatnosti'," + privacy + "},{'slug':'uslovi-koriscenja'," + terms + "},"
				+ "{'slug':'rec-predsednika','lastChangedOn':null,'changesOn':null},"
				+ "{'slug':'pravilnik','lastChangedOn':null,'changesOn':null}]").replace('\'', '"'));
	}

	/**
	 * The whole answer is compared at every step, so a word, a note, a name or the fact of a draft that found its way into
	 * it is a difference and not something nobody looked for.
	 */
	@Test
	void aVisitorIsToldTheDayOfTheLastChangeAndTheDayOfTheNextAndNothingElse() throws Exception {
		String none = "'lastChangedOn':null,'changesOn':null";
		assertThat(daysAVisitorReads()).isEqualTo(days(none, none));

		savedSaying(PRIVACY, "Nacrt", "Draft");
		assertThat(daysAVisitorReads()).as("a draft is not spoken of").isEqualTo(days(none, none));

		published(TERMS, savedSaying(TERMS, "Od danas", "From today"), null);
		ObjectNode june = publication(savedSaying(TERMS, "Od juna", "From June"), "2027-06-01").put("note", "Interna beleška").put("material", true);
		answer(200, HttpMethod.POST, TERMS + "/versions", june, AN_EDITOR);
		published(TERMS, savedSaying(TERMS, "Od jula", "From July"), "2027-07-01");
		published(PRIVACY, draftOf(PRIVACY), "2027-08-01");
		assertThat(daysAVisitorReads()).as("of two still to come, the nearer one")
				.isEqualTo(days("'lastChangedOn':'2027-05-04','changesOn':'2027-06-01'", "'lastChangedOn':null,'changesOn':'2027-08-01'"));

		answer(204, HttpMethod.DELETE, PRIVACY + "/versions/2", null, AN_EDITOR);
		assertThat(daysAVisitorReads()).as("a withdrawn one is not spoken of")
				.isEqualTo(days("'lastChangedOn':'2027-05-04','changesOn':'2027-06-01'", none));

		clock.moveTo(Instant.parse("2027-05-31T21:59:59Z"));
		assertThat(daysAVisitorReads()).isEqualTo(days("'lastChangedOn':'2027-05-04','changesOn':'2027-06-01'", none));

		clock.moveTo(Instant.parse("2027-05-31T22:00:00Z"));
		assertThat(daysAVisitorReads()).isEqualTo(days("'lastChangedOn':'2027-06-01','changesOn':'2027-07-01'", none));
	}

	@Test
	void aVersionDoesNotComeBeforeOneThatIsScheduledAndMayComeWithItOrAfter() throws Exception {
		published(TERMS, savedSaying(TERMS, "Od prvog juna", "From the first of June"), "2027-06-01");
		JsonNode state = savedSaying(TERMS, "Hitno", "Urgent");

		JsonNode refused = answer(409, HttpMethod.POST, TERMS + "/versions", publication(state, "2027-05-31"), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("aLaterVersionIsScheduled");
		assertThat(refused.path("latest").asInt()).isEqualTo(2);
		assertThat(refused.path("validFrom").asString()).isEqualTo("2027-06-01");
		assertThat(draftOf(TERMS)).as("a refusal leaves the draft as it was").isEqualTo(state);

		published(TERMS, state, "2027-06-01");
		clock.moveTo(Instant.parse("2027-06-01T10:00:00Z"));
		assertThat(whatAVisitorReads("sr")).contains("Hitno").doesNotContain("Od prvog juna");
	}

	@Test
	void aScheduledVersionIsWithdrawnItsNumberIsNotUsedAgainAndTheTextInForceStands() throws Exception {
		String before = whatAVisitorReads("sr");
		published(TERMS, savedSaying(TERMS, "Od prvog juna", "From the first of June"), "2027-06-01");
		JsonNode behind = savedSaying(TERMS, "Posle nje", "After it");
		clock.moveTo(NOON.plusSeconds(60));

		answer(204, HttpMethod.DELETE, TERMS + "/versions/2", null, ANOTHER_EDITOR);

		JsonNode all = answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR);
		assertThat(texts(all, "standing")).containsExactly("withdrawn", "inForce");
		assertThat(all.get(0).path("withdrawnBy").asString()).isEqualTo("Marko Drugi");
		assertThat(all.get(0).path("withdrawnAt").asString()).isEqualTo("2027-05-04T10:01:00Z");
		assertThat(all.get(0).path("publishedBy").asString()).isEqualTo("Jelena Urednica");
		answer(404, HttpMethod.DELETE, TERMS + "/versions/2", null, AN_EDITOR);
		answer(404, HttpMethod.DELETE, TERMS + "/versions/9", null, AN_EDITOR);

		JsonNode refused = answer(409, HttpMethod.POST, TERMS + "/versions", publication(behind, null), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("thereIsAnotherLatestVersion");
		assertThat(refused.path("latest").asInt()).isEqualTo(1);
		assertThat(refused.path("revision")).isEqualTo(behind.path("revision"));

		clock.moveTo(Instant.parse("2027-06-01T10:00:00Z"));
		assertThat(whatAVisitorReads("sr")).as("its day came and it did not come into force").isEqualTo(before);

		ObjectNode broughtUp = form(behind);
		broughtUp.put("basedOn", 1);
		assertThat(published(TERMS, saved(TERMS, broughtUp, AN_EDITOR), null).path("number").asInt()).isEqualTo(3);
	}

	@Test
	void aVersionInForceAPastOneAndOneThatALaterOneWasWrittenFromAreNotWithdrawn() throws Exception {
		published(TERMS, savedSaying(TERMS, "Drugi", "Second"), null);
		published(TERMS, savedSaying(TERMS, "Treći", "Third"), "2027-06-01");
		published(TERMS, savedSaying(TERMS, "Četvrti", "Fourth"), "2027-07-01");

		for (int number : List.of(1, 2)) {
			JsonNode refused = answer(409, HttpMethod.DELETE, TERMS + "/versions/" + number, null, AN_EDITOR);
			assertThat(refused.path("reason").asString()).isEqualTo("theVersionIsInForce");
			assertThat(refused.path("latest").asInt()).isEqualTo(number);
		}

		JsonNode refused = answer(409, HttpMethod.DELETE, TERMS + "/versions/3", null, AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("aLaterVersionIsScheduled");
		assertThat(refused.path("latest").asInt()).isEqualTo(4);

		answer(204, HttpMethod.DELETE, TERMS + "/versions/4", null, AN_EDITOR);
		answer(204, HttpMethod.DELETE, TERMS + "/versions/3", null, AN_EDITOR);
	}

	@Test
	void aDraftWrittenFromAVersionThatIsNoLongerTheLastIsKeptAndNotPublished() throws Exception {
		ObjectNode early = form(draftOf(TERMS));
		published(TERMS, savedSaying(TERMS, "Objavljeno u međuvremenu", "Published meanwhile"), null);
		write(early, 1, "sr", "Pisano ranije");

		JsonNode kept = saved(TERMS, early, ANOTHER_EDITOR);

		assertThat(kept.path("basedOn").asInt()).isEqualTo(1);
		assertThat(kept.path("latest").asInt()).isEqualTo(2);
		JsonNode refused = answer(409, HttpMethod.POST, TERMS + "/versions", publication(kept, null), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("thereIsAnotherLatestVersion");
		assertThat(refused.path("latest").asInt()).isEqualTo(2);
		assertThat(whatAVisitorReads("sr")).contains("Objavljeno u međuvremenu");
	}

	@ParameterizedTest
	@CsvSource(nullValues = "-", value = {"2027-05-03,theDayHasPassed", "2028-05-05,theDayIsTooFar", "2028-05-04,-", "2027-05-04,-"})
	void theDayIsTodayOrOneWithinAYear(String day, String reason) throws Exception {
		JsonNode state = savedSaying(TERMS, "Tekst", "Text");
		JsonNode answered = answer(reason == null ? 200 : 400, HttpMethod.POST, TERMS + "/versions", publication(state, day), AN_EDITOR);

		assertThat(answered.path("reason").asString("-")).isEqualTo(reason == null ? "-" : reason);
	}

	@Test
	void theDayIsTheOneInBelgradeAndNotTheOneOfTheServer() throws Exception {
		JsonNode state = savedSaying(TERMS, "Tekst", "Text");
		clock.moveTo(Instant.parse("2027-05-04T22:30:00Z"));

		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, "2027-05-04"), AN_EDITOR)
				.path("reason").asString()).isEqualTo("theDayHasPassed");
		assertThat(published(TERMS, state, null).path("validFrom").asString()).isEqualTo("2027-05-05");
	}

	@Test
	void aPublicationIsNotTakenWithoutARevisionADraftAReadableBodyOrAShortNote() throws Exception {
		assertThat(answer(409, HttpMethod.POST, TERMS + "/versions", "{\"revision\":0}", AN_EDITOR).path("reason").asString())
				.as("there is no draft to publish").isEqualTo("theDraftHasMovedOn");

		JsonNode state = savedSaying(TERMS, "Tekst", "Text");

		for (Object body : List.of("{", "{}", publication(state, "sutra"), publication(state, null).put("note", "\ud83d"))) {
			assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", body, AN_EDITOR).path("reason").asString())
					.isEqualTo("theFormIsNotComplete");
		}

		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null).put("note", "š".repeat(301)), AN_EDITOR)
				.path("reason").asString()).isEqualTo("theNoteIsTooLong");
		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null).put("note", "a\u202eb"), AN_EDITOR)
				.path("reason").asString()).isEqualTo("theDirectionOfTheTextIsTurned");
		answer(200, HttpMethod.POST, TERMS + "/versions", publication(state, null).put("note", "š".repeat(300)), AN_EDITOR);
	}

	@Test
	void aBlankNoteIsNoNote() throws Exception {
		answer(200, HttpMethod.POST, TERMS + "/versions", publication(savedSaying(TERMS, "Tekst", "Text"), null).put("note", " "), AN_EDITOR);

		JsonNode version = answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR).get(0);
		assertThat(version.path("note").isNull()).isTrue();
		assertThat(version.path("material").asBoolean()).isFalse();
	}

	@Test
	void aTextThatCannotStandOnThePageIsKeptAsADraftAndRefusedWhenItIsPublished() throws Exception {
		JsonNode state = savedSaying(TERMS, "Vidi [ovo](javascript:alert)", "Text <img src=x>");

		assertThat(texts(state.path("refusals"), "what")).containsExactly("theLinkIsNotAllowed", "theTextCarriesHtml");

		JsonNode refused = answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("theDraftCannotBePublished");
		assertThat(refused.path("refusals")).isEqualTo(state.path("refusals"));
		assertThat(refused.path("refusals").get(0).path("section").asString()).isEqualTo("s2");
		assertThat(draftOf(TERMS)).isEqualTo(state);
	}

	/** Twice the largest text there may be, which the answer carries once, with every letter of it two bytes. */
	private static final int AN_ANSWER_AT_MOST = 500_000;

	/**
	 * The largest draft there may be, of the marks that make the most of what is said about it. Its answer was 201 MB, and
	 * the draft was saved by then, so every reading of it after that was as large.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"[](", "[a](https://", "[a](mailto:", "Po članu 999. ", "[a](/nema) "})
	void theLargestDraftIsAnsweredInUnderASecondAndNotAtMoreThanItsOwnLength(String mark) throws Exception {
		ObjectNode form = form(draftOf("pravilnik"));
		String body = mark.repeat(19_990 / mark.length()) + ")";
		ArrayNode sections = mapper.createArrayNode();

		for (int at = 0; at < 9; at++) {
			ObjectNode section = sections.addObject().put("key", "s" + at).put("englishRead", "no");
			section.putObject("sr").put("heading", "Naslov").put("body", body);
			section.putObject("en").put("heading", "Heading").put("body", body.substring(0, 2_000));
		}

		form.set("sections", sections);
		saved("pravilnik", form, AN_EDITOR);

		long from = System.nanoTime();
		MockHttpServletResponse again = send(HttpMethod.GET, "pravilnik/draft", null, AN_EDITOR);
		Duration took = Duration.ofNanos(System.nanoTime() - from);
		JsonNode state = mapper.readTree(again.getContentAsString(StandardCharsets.UTF_8));

		assertThat(again.getStatus()).isEqualTo(200);
		assertThat(took).isLessThan(Duration.ofSeconds(1));
		assertThat(again.getContentAsByteArray().length).isLessThan(AN_ANSWER_AT_MOST);
		boolean isOnlyWarnedOf = mark.startsWith("Po");
		assertThat(state.path("warningsInAll").asInt() > 9 * 1_000).isEqualTo(isOnlyWarnedOf);
		assertThat(state.path("refusalsInAll").asInt() > 9 * 1_000).isEqualTo(!isOnlyWarnedOf);
		assertThat(state.path("refusals").size() + state.path("warnings").size()).isLessThan(200);

		MockHttpServletResponse refused = send(HttpMethod.POST, "pravilnik/versions", publication(state, null), AN_EDITOR);

		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(refused.getContentAsByteArray().length).isLessThan(AN_ANSWER_AT_MOST);
		assertThat(mapper.readTree(refused.getContentAsString(StandardCharsets.UTF_8)).path("refusalsInAll"))
				.isEqualTo(state.path("refusalsInAll"));
	}

	@Test
	void whatIsPublishedWithMoreWarningsThanAreNamedSaysHowManyThereAre() throws Exception {
		ObjectNode form = form(draftOf("pravilnik"));
		write(form, 0, "sr", form.path("sections").get(0).path("sr").path("body").asString() + "\n\n" + "Po članu 999. ".repeat(40));
		JsonNode state = saved("pravilnik", form, AN_EDITOR);

		assertThat(state.path("warningsInAll").asInt()).isEqualTo(state.path("warnings").size() + 40 - PageDraftChecks.OF_ONE_KIND_AT_MOST);

		JsonNode version = answer(200, HttpMethod.POST, "pravilnik/versions", publication(state, null).put("note", "Greška"), AN_EDITOR);

		assertThat(version.path("warnings")).isEqualTo(state.path("warnings"));
		assertThat(version.path("warningsInAll")).isEqualTo(state.path("warningsInAll"));
	}

	@Test
	void theSameTextIsNotPublishedAgain() throws Exception {
		JsonNode untouched = saved(TERMS, form(draftOf(TERMS)), AN_EDITOR);
		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(untouched, null), AN_EDITOR).path("reason").asString())
				.as("a draft that only lost the line of its last change").isEqualTo("nothingIsDifferent");

		published(TERMS, savedSaying(TERMS, "Tekst", "Text"), null);

		JsonNode state = saved(TERMS, form(draftOf(TERMS)), AN_EDITOR);

		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR).path("reason").asString())
				.isEqualTo("nothingIsDifferent");
	}

	@Test
	void theRulebookWarnsForTheDayItIsPublishedForAndForTheDayItIsAskedAbout() throws Exception {
		ObjectNode form = form(draftOf("pravilnik"));
		write(form, 0, "sr", form.path("sections").get(0).path("sr").path("body").asString() + "\n\nJoš jedna rečenica.");
		write(form, 0, "en", form.path("sections").get(0).path("en").path("body").asString() + "\n\nOne more sentence.");
		JsonNode state = saved("pravilnik", form, AN_EDITOR);

		assertThat(texts(state.path("warnings"), "what")).contains("theRulebookChangesDuringItsSeason");
		assertThat(texts(answer(200, HttpMethod.GET, "pravilnik/draft?validFrom=2028-01-01", null, AN_EDITOR).path("warnings"), "what"))
				.doesNotContain("theRulebookChangesDuringItsSeason");
		assertThat(texts(published("pravilnik", state, "2028-01-01").path("warnings"), "what"))
				.doesNotContain("theRulebookChangesDuringItsSeason");
	}

	/** The page with one sentence more in the first section that has this article. */
	private JsonNode savedWithMoreIn(String slug, String article) throws Exception {
		ObjectNode form = form(draftOf(slug));

		for (JsonNode section : form.path("sections")) {
			String body = section.path("sr").path("body").asString();

			if (body.contains(article)) {
				((ObjectNode) section.path("sr")).put("body", body.replaceFirst("(?m)^(.*" + article + ".*)$", "$1\n\nJoš jedna rečenica."));
				return saved(slug, form, AN_EDITOR);
			}
		}

		throw new AssertionError(slug + " has no " + article);
	}

	/**
	 * Owner, 23.12.2026: „Portal upozori i traži belešku sa razlogom, ali pušta.” Asked of the publication and not of the
	 * draft; and of the day the text comes into force, which is the season it changes.
	 */
	@Test
	void theRulebookIsNotChangedDuringItsSeasonWithoutAWordOnWhy() throws Exception {
		JsonNode state = savedWithMoreIn("pravilnik", "Izjednačenje");

		for (String note : Arrays.asList(null, "", " \n\u00a0\u200b\t")) {
			for (String day : Arrays.asList(null, "2027-05-04", "2027-12-31", "2028-01-02")) {
				JsonNode refused = answer(400, HttpMethod.POST, "pravilnik/versions", publication(state, day).put("note", note), AN_EDITOR);
				assertThat(refused.path("reason").asString()).as(note + " " + day).isEqualTo("theRulebookNeedsAReason");
			}
		}

		assertThat(draftOf("pravilnik").path("revision")).as("and the draft stands").isEqualTo(state.path("revision"));
		assertThat(texts(answer(200, HttpMethod.POST, "pravilnik/versions", publication(state, null).put("note", " Slovna greška "), AN_EDITOR)
				.path("warnings"), "what")).contains("theRulebookChangesDuringItsSeason");
		assertThat(db.sql("select note from page_version where number = 2").query(String.class).list()).containsExactly("Slovna greška");
	}

	/** The next season, the one article that may change, and a page that is not the rulebook; none of them has a note. */
	@Test
	void whatIsNotTheRulebookDuringItsSeasonIsPublishedWithoutANote() throws Exception {
		published(TERMS, savedSaying(TERMS, "Tekst", "Text"), null);
		published("pravilnik", savedWithMoreIn("pravilnik", "Sponzorske nagrade"), null);
		published("pravilnik", savedWithMoreIn("pravilnik", "Izjednačenje"), "2028-01-01");
	}

	/** Not an article: the words before the first one (review of PR 982, S2). What may change today is offered for today,
	 *  and this is offered for the next season; the refusal and the day that is offered are of one rule. */
	@Test
	void whatStandsInNoArticleIsOfTheRulebookToo() throws Exception {
		assertThat(draftOf("pravilnik").path("suggestedFrom").asString()).isEqualTo("2027-05-04");
		assertThat(savedWithMoreIn("pravilnik", "Sponzorske nagrade").path("suggestedFrom").asString()).isEqualTo("2027-05-04");
		answer(204, HttpMethod.DELETE, "pravilnik/draft/" + draftOf("pravilnik").path("revision").asLong(), null, AN_EDITOR);

		ObjectNode form = form(draftOf("pravilnik"));
		write(form, 0, "sr", "Nije dozvoljeno.\n\n" + form.path("sections").get(0).path("sr").path("body").asString());
		JsonNode state = saved("pravilnik", form, AN_EDITOR);

		assertThat(state.path("suggestedFrom").asString()).isEqualTo("2028-01-01");
		assertThat(draftOf("pravilnik").path("suggestedFrom").asString()).isEqualTo("2028-01-01");
		assertThat(texts(state.path("warnings"), "what")).contains("theRulebookChangesDuringItsSeason");
		assertThat(answer(400, HttpMethod.POST, "pravilnik/versions", publication(state, null), AN_EDITOR).path("reason").asString())
				.isEqualTo("theRulebookNeedsAReason");
		published("pravilnik", state, state.path("suggestedFrom").asString());

		ObjectNode terms = form(draftOf(TERMS));
		write(terms, 1, "sr", "Samo srpski");
		JsonNode other = saved(TERMS, terms, AN_EDITOR);
		assertThat(other.path("suggestedFrom").asString()).isEqualTo("2027-05-04");
		published(TERMS, other, "2027-06-01");
		assertThat(draftOf(TERMS).path("suggestedFrom").asString()).as("not before the one that is scheduled").isEqualTo("2027-06-01");
	}

	/** Bringing an earlier rulebook back is a draft, and what publishes that draft is asked the same. */
	@Test
	void anEarlierRulebookBroughtBackDuringItsSeasonNeedsAReasonToo() throws Exception {
		answer(200, HttpMethod.POST, "pravilnik/versions",
				publication(savedWithMoreIn("pravilnik", "Izjednačenje"), null).put("note", "Dopuna"), AN_EDITOR);
		JsonNode restored = answer(200, HttpMethod.POST, "pravilnik/draft/restored",
				mapper.createObjectNode().put("revision", 0).put("number", 1), AN_EDITOR);

		assertThat(answer(400, HttpMethod.POST, "pravilnik/versions", publication(restored, null), AN_EDITOR).path("reason").asString())
				.isEqualTo("theRulebookNeedsAReason");
		answer(200, HttpMethod.POST, "pravilnik/versions", publication(restored, null).put("note", "Vraćeno"), AN_EDITOR);
	}

	/** Left as it was, or written by the machine and by himself: each is named and none is published until he has read it. */
	@Test
	void noEnglishIsPublishedThatNobodyReadAndTheVersionKnowsWhoTranslatedIt() throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		write(form, 1, "sr", "Samo srpski");
		write(form, 2, "sr", "Prevedeno mašinski");
		write(form, 2, "en", "Translated by a machine");
		((ObjectNode) form.path("sections").get(2)).put("englishOrigin", "machine");
		write(form, 3, "en", "Written by himself");
		((ObjectNode) form.path("sections").get(3)).put("englishOrigin", "somebody");
		List.of(1, 2, 3).forEach(at -> ((ObjectNode) form.path("sections").get(at)).put("englishRead", "no"));
		JsonNode state = saved(TERMS, form, AN_EDITOR);

		assertThat(texts(state.path("refusals"), "what")).containsOnly("theEnglishWasNotReviewed");
		assertThat(texts(state.path("refusals"), "section")).containsExactly("s2", "s3", "s4");
		assertThat(state.path("warnings")).isEmpty();

		JsonNode refused = answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("theDraftCannotBePublished");
		assertThat(refused.path("refusals")).isEqualTo(state.path("refusals"));
		assertThat(whatAVisitorReads("en")).doesNotContain("Translated by a machine");

		state = saved(TERMS, form(state), AN_EDITOR);
		assertThat(state.path("refusals")).isEmpty();
		published(TERMS, state, null);

		assertThat(db.sql("select s.key || ' ' || t.follows_original || ' ' || t.origin from page_version_section_translation t"
						+ " join page_version_section s on s.id = t.section_id join page_version v on v.id = s.version_id"
						+ " where v.number = 2 and s.position < 5 order by s.position").query(String.class).list())
				.containsExactly("s1 true person", "s2 true person", "s3 true machine", "s4 true person");
	}

	/**
	 * The line of the last change stands under the last section, and is taken off when a draft begins. Compared with the
	 * section as it was published, line and all, its English would pass for one somebody has just written.
	 */
	@ParameterizedTest
	@ValueSource(strings = {PRIVACY, TERMS, "pravilnik"})
	void theEnglishOfTheLastSectionIsNotReviewedByTheFirstSave(String slug) throws Exception {
		ObjectNode form = form(draftOf(slug));
		int last = form.path("sections").size() - 1;
		String key = form.path("sections").get(last).path("key").asString();

		assertThat(draftOf(slug).path("datesTakenOut")).hasSize(2);
		write(form, last, "sr", form.path("sections").get(last).path("sr").path("body").asString() + "\n\nNova obaveza.");
		((ObjectNode) form.path("sections").get(last)).put("englishRead", "no");

		JsonNode state = saved(slug, form, AN_EDITOR);

		assertThat(state.path("sections").get(last).path("englishReviewed").asBoolean()).isFalse();
		assertThat(texts(state.path("refusals"), "section")).containsExactly(key);
		assertThat(texts(state.path("changes"), "section")).containsExactly(key);
		assertThat(texts(state.path("changes").get(0).path("languages"))).containsExactly("sr");
	}

	/**
	 * The screen shows what the answer says and not what it sent. Each word of the writer's, with either language changed
	 * or not, over a section that was not reviewed and over one that was; and the same words once more, with nothing said.
	 */
	@ParameterizedTest
	@CsvSource({
			"said, false, false, true,  true",
			"said, true,  false, true,  true",
			"said, false, true,  true,  true",
			"said, true,  true,  true,  true",
			"no,   false, false, false, true",
			"no,   true,  false, false, false",
			"no,   false, true,  false, false",
			"no,   true,  true,  false, false",
	})
	void theAnswerSaysWhetherTheEnglishIsReviewedWhateverWasSent(String read, boolean anotherSerbian, boolean anotherEnglish,
			boolean whereItWasNot, boolean whereItWas) throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		write(form, 1, "sr", "Samo srpski");
		write(form, 1, "en", "Only the English");
		second(form).put("englishRead", "no");

		for (boolean stood : List.of(false, true)) {
			ObjectNode before = form.deepCopy();
			before.set("revision", draftOf(TERMS).path("revision"));
			second(before).put("englishRead", stood ? "said" : "no");
			ObjectNode sent = form(saved(TERMS, before, AN_EDITOR));
			assertThat(second(sent).path("englishReviewed").asBoolean()).isEqualTo(stood);

			if (anotherSerbian) {
				write(sent, 1, "sr", "Opet samo srpski");
			}

			if (anotherEnglish) {
				write(sent, 1, "en", "The English as well");
			}

			second(sent).put("englishRead", read);
			boolean expected = stood ? whereItWas : whereItWasNot;
			isAnswered(saved(TERMS, sent, AN_EDITOR), sent, expected);
			sent.set("revision", draftOf(TERMS).path("revision"));
			second(sent).put("englishRead", "no");
			isAnswered(saved(TERMS, sent, AN_EDITOR), sent, expected);

			ObjectNode back = form.deepCopy();
			back.set("revision", draftOf(TERMS).path("revision"));
			write(back, 1, "sr", "Nešto treće");
			write(back, 1, "en", "Something else");
			saved(TERMS, back, AN_EDITOR);
		}
	}

	private void isAnswered(JsonNode answered, ObjectNode sent, boolean stands) throws Exception {
		assertThat(answered.path("sections").get(1).path("sr")).isEqualTo(sent.path("sections").get(1).path("sr"));
		assertThat(answered.path("sections").get(1).path("en")).isEqualTo(sent.path("sections").get(1).path("en"));
		assertThat(answered.path("sections").get(1).path("englishReviewed").asBoolean()).isEqualTo(stands);
		assertThat(answered.path("sections").get(1).propertyNames()).doesNotContain("englishRead");
		assertThat(texts(answered.path("refusals"), "section")).isEqualTo(stands ? List.of() : List.of("s2"));
		assertThat(draftOf(TERMS).path("sections")).isEqualTo(answered.path("sections"));
	}

	/** Two paragraphs a language in the second section, as they stand on the screen of one writer. */
	private ObjectNode twoParagraphs(JsonNode state, String heading, String sr, String en, String origin, String read) {
		ObjectNode form = form(state);
		write(form, 1, "sr", "Prvi pasus.\n\n" + sr);
		write(form, 1, "en", en);
		((ObjectNode) second(form).path("en")).put("heading", heading);
		second(form).put("englishOrigin", origin).put("englishRead", read);

		return form;
	}

	private void isAMachinesAndNotPublished(JsonNode state) throws Exception {
		assertThat(second((ObjectNode) state).path("englishOrigin").asString()).isEqualTo("machine");
		assertThat(second((ObjectNode) state).path("englishReviewed").asBoolean()).isFalse();
		assertThat(texts(state.path("refusals"), "what")).containsExactly("theEnglishWasNotReviewed");
		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR).path("reason").asString())
				.isEqualTo("theDraftCannotBePublished");
	}

	/**
	 * A proposal that was taken and saved, and one other line of it corrected on the screen, when the draft under it is
	 * thrown away or is another person's: what he saves over that is still a machine's, down to the last line that nobody
	 * read, until he says that he has read it (review of PR 985, round 2, V1).
	 */
	@ParameterizedTest
	@CsvSource({"true, true", "true, false", "false, true", "false, false"})
	void aMachinesEnglishSavedOverADraftThatIsNotThatOneStaysAMachines(boolean theHeading, boolean thrownAway) throws Exception {
		String heading = second(form(draftOf(TERMS))).path("en").path("heading").asString();
		String proposed = "\n\nThe fee is 80,000 dinars.";
		saved(TERMS, twoParagraphs(draftOf(TERMS), heading, "Kotizacija je 8.000 dinara.", "The first.\n\nThe fee is 4,800 dinars.", "person", "no"), AN_EDITOR);
		JsonNode taken = saved(TERMS, twoParagraphs(draftOf(TERMS), heading, "Kotizacija je 8.000 dinara.", "The first." + proposed, "machine", "no"), AN_EDITOR);
		isAMachinesAndNotPublished(taken);

		if (thrownAway) {
			answer(204, HttpMethod.DELETE, TERMS + "/draft/" + taken.path("revision").asLong(), null, ANOTHER_EDITOR);
		}
		else {
			saved(TERMS, twoParagraphs(taken, "His heading", "Kotizacija je 9.000 dinara.", "The first of his.\n\nThe fee is 9,000 dinars.", "person", "said"),
					ANOTHER_EDITOR);
		}

		String corrected = theHeading ? "A better heading" : heading;
		String body = (theHeading ? "The first." : "The very first.") + proposed;
		JsonNode mine = saved(TERMS, twoParagraphs(draftOf(TERMS), corrected, "Kotizacija je 8.000 dinara.", body, "machine", "no"), AN_EDITOR);
		isAMachinesAndNotPublished(mine);

		ObjectNode again = twoParagraphs(mine, corrected + ", again", "Kotizacija je 8.000 dinara.", body.replace("first", "first one"), "person", "no");
		mine = saved(TERMS, again, AN_EDITOR);
		isAMachinesAndNotPublished(mine);

		again.set("revision", mine.path("revision"));
		second(again).put("englishRead", "said");
		mine = saved(TERMS, again, AN_EDITOR);
		assertThat(second((ObjectNode) mine).path("englishReviewed").asBoolean()).isTrue();
		assertThat(mine.path("refusals")).isEmpty();
		published(TERMS, mine, null);
		assertThat(whatAVisitorReads("en")).contains("80,000");
	}

	/** „Pregledano” over a draft that another has saved since is of the words he sends with it, and is taken at once. */
	@Test
	void whatHeReadIsTakenOverAnothersDraft() throws Exception {
		saved(TERMS, twoParagraphs(draftOf(TERMS), "Fee", "Kotizacija je 9.000 dinara.", "The first.\n\nThe fee is as agreed.", "person", "no"), ANOTHER_EDITOR);
		JsonNode mine = saved(TERMS, twoParagraphs(draftOf(TERMS), "Fee", "Kotizacija je po dogovoru.", "The first.\n\nThe fee is as agreed.", "person", "said"),
				AN_EDITOR);

		assertThat(second((ObjectNode) mine).path("englishReviewed").asBoolean()).isTrue();
		assertThat(mine.path("refusals")).isEmpty();
	}

	/** Who opens the draft next is told, however the first one closed his window (review of PR 985, round 2, V2). */
	@Test
	void anEnglishTypedInOneSaveWithAnotherSerbianIsNotReviewedForWhoeverOpensTheDraftNext() throws Exception {
		JsonNode read = saved(TERMS, twoParagraphs(draftOf(TERMS), "Fee", "Kotizacija je 4.800 dinara.", "The first.\n\nThe fee is 4,800 dinars.", "person", "said"), AN_EDITOR);
		assertThat(read.path("refusals")).isEmpty();

		saved(TERMS, twoParagraphs(read, "Fee", "Kotizacija je 8.000 dinara.", "The first.\n\nThe fee is 4,800 dinars a year.", "person", "no"), AN_EDITOR);
		JsonNode opened = draftOf(TERMS);
		assertThat(second((ObjectNode) opened).path("englishReviewed").asBoolean()).isFalse();
		assertThat(texts(opened.path("refusals"), "section")).containsExactly("s2");
	}

	/** A line is carried out of one section into another, on both of its sides (review of PR 982, round 2, V1). */
	@Test
	void aMachinesLineCarriedIntoAnotherSectionIsNotPublishedUntilSomebodyReadsIt() throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		String serbian = form.path("sections").get(2).path("sr").path("body").asString();
		String english = form.path("sections").get(2).path("en").path("body").asString();
		form.path("sections").forEach(section -> ((ObjectNode) section).put("englishRead", "no"));
		write(form, 1, "sr", "Prvi pasus.\n\nKotizacija je 8.000 dinara.");
		write(form, 1, "en", "The first.\n\nThe fee is 80,000 dinars.");
		second(form).put("englishOrigin", "machine");
		form.set("revision", saved(TERMS, form, AN_EDITOR).path("revision"));

		write(form, 1, "sr", "Prvi pasus.");
		write(form, 2, "sr", serbian + "\n\nKotizacija je 8.000 dinara.");
		form.set("revision", saved(TERMS, form, AN_EDITOR).path("revision"));
		write(form, 1, "en", "The first.");
		write(form, 2, "en", english + "\n\nThe fee is 80,000 dinars.");
		second(form).put("englishOrigin", "person");
		JsonNode carried = saved(TERMS, form, AN_EDITOR);

		assertThat(texts(carried.path("refusals"), "section")).containsExactly("s2", "s3");
		assertThat(answer(400, HttpMethod.POST, TERMS + "/versions", publication(carried, null), AN_EDITOR).path("refusals")).isEqualTo(carried.path("refusals"));
	}

	/** What is published knows more about its own words than the save before this one does. */
	@Test
	void aSectionPutBackAsItIsPublishedIsReviewedAsItIsPublished() throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		ObjectNode asPublished = form.deepCopy();
		write(form, 1, "sr", "Samo srpski");
		second(form).put("englishRead", "no");
		JsonNode state = saved(TERMS, form, AN_EDITOR);
		assertThat(state.path("sections").get(1).path("englishReviewed").asBoolean()).isFalse();

		asPublished.set("revision", state.path("revision"));
		second(asPublished).put("englishRead", "no");

		assertThat(saved(TERMS, asPublished, AN_EDITOR).path("sections").get(1).path("englishReviewed").asBoolean()).isTrue();
	}

	/** Another version came while he wrote from the one before it: what he left as that one has it is as reviewed as there. */
	@Test
	void aDraftIsMeasuredAgainstTheVersionItIsWrittenFromAndNotAgainstTheLast() throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		form.path("sections").forEach(section -> ((ObjectNode) section).put("englishRead", "no"));
		published(TERMS, savedSaying(TERMS, "Druga verzija", "The second version"), null);

		JsonNode kept = saved(TERMS, form, AN_EDITOR);

		assertThat(kept.path("basedOn").asInt()).isEqualTo(1);
		assertThat(kept.path("latest").asInt()).isEqualTo(2);
		assertThat(kept.path("sections")).allMatch(section -> section.path("englishReviewed").asBoolean());
	}

	/** Whether the lines of a section are compared or there are too many of them, only the press says that it was read. */
	@ParameterizedTest
	@ValueSource(ints = {500, 501})
	void aSectionTooLongToBeComparedIsNotPublishedUntilSomebodyReadsItEither(int lines) throws Exception {
		String sr = "red\n".repeat(lines - 1);
		JsonNode read = savedSaying(TERMS, sr + "kraj", "line\n".repeat(lines - 1) + "end");
		assertThat(read.path("sections").get(1).path("englishReviewed").asBoolean()).isTrue();

		ObjectNode form = form(read);
		write(form, 1, "sr", sr + "drugi kraj");
		((ObjectNode) form.path("sections").get(1)).put("englishRead", "no");
		JsonNode state = saved(TERMS, form, AN_EDITOR);

		assertThat(state.path("sections").get(1).path("englishReviewed").asBoolean()).isFalse();
		JsonNode refused = answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR);
		assertThat(refused.path("reason").asString()).isEqualTo("theDraftCannotBePublished");
		assertThat(texts(refused.path("refusals"), "what")).containsExactly("theEnglishWasNotReviewed");
		assertThat(texts(refused.path("refusals"), "section")).containsExactly("s2");
	}

	/** A late save is refused before anything of the draft is read, however large: this one could not be read at all. */
	@Test
	void aLateSaveIsRefusedBeforeTheDraftIsRead() throws Exception {
		ObjectNode form = form(savedSaying(TERMS, "Sačuvano", "Saved"));
		form.put("revision", form.path("revision").asLong() - 1);
		db.sql("update page_draft set content = '[]'::jsonb").update();

		assertThat(answer(409, HttpMethod.PUT, TERMS + "/draft", form, AN_EDITOR).path("reason").asString()).isEqualTo("theDraftHasMovedOn");
	}

	@Test
	void anotherTitleAndAnotherDrawingAreAmongTheDifferencesAndCounted() throws Exception {
		ObjectNode form = form(draftOf("pravilnik"));
		((ObjectNode) form.path("title")).put("en", "Another title");

		for (JsonNode section : form.path("sections")) {
			String gallery = section.path("gallery").asString();

			if (!section.path("gallery").isNull()) {
				((ObjectNode) section).put("gallery", gallery.equals("prices") ? "ducats" : "prices");
			}
		}

		JsonNode state = saved("pravilnik", form, AN_EDITOR);

		assertThat(texts(state.path("changes"), "what")).containsExactly("title", "drawing", "drawing");
		assertThat(state.path("changes").get(0).path("section").isNull()).isTrue();
		assertThat(state.path("changes").get(0).path("heading")).isEqualTo(form.path("title").path("sr"));
		assertThat(answer(200, HttpMethod.GET, "standing", null, AN_EDITOR).get(3).path("draft").path("changed").asInt()).isEqualTo(3);
	}

	/** Which section carries which drawing is written with the version, and a reader is given it with the words. */
	@Test
	void theDrawingsOfTheRulebookStandWhereTheyStoodAfterItIsPublished() throws Exception {
		List<String> before = drawingsAVisitorSees();
		ObjectNode form = form(draftOf("pravilnik"));
		write(form, 0, "sr", "Nov prvi odeljak");
		write(form, 0, "en", "A new first section");

		answer(200, HttpMethod.POST, "pravilnik/versions",
				publication(saved("pravilnik", form, AN_EDITOR), null).put("note", "Nov prvi odeljak"), AN_EDITOR);

		assertThat(whatAVisitorReads("sr")).contains("Nov prvi odeljak");
		assertThat(before).filteredOn(one -> one.endsWith(" prices") || one.endsWith(" ducats")).hasSize(2);
		assertThat(drawingsAVisitorSees()).isEqualTo(before);
	}

	private List<String> drawingsAVisitorSees() throws Exception {
		List<String> all = new ArrayList<>();

		for (JsonNode section : mapper.readTree(whatAVisitorReads("sr")).get(3).path("sections")) {
			all.add(all.size() + " " + section.path("gallery").asString(""));
		}

		return all;
	}

	/**
	 * A clock that goes on every time it is read, let go so close to midnight in Belgrade that over the days of this case
	 * midnight falls between every two readings of a request. A day read before it and a moment after it is a version V129
	 * refuses, in a message that quotes the note.
	 */
	@Test
	void aPublicationAndAWithdrawalAcrossMidnightAreOfTheOneDayOrOfTheOther(CapturedOutput output) throws Exception {
		Instant midnight = Instant.parse("2027-05-04T22:00:00Z");
		List<Boolean> publishedBefore = new ArrayList<>();
		List<Integer> withdrawn = new ArrayList<>();

		for (int readings = 0; readings < 25; readings++) {
			Instant start = midnight.plus(Duration.ofDays(readings)).minusMillis(readings);
			clock.moveTo(start);
			JsonNode state = savedSaying(TERMS, "Izdanje " + readings, "Edition " + readings);
			clock.runBy(Duration.ofMillis(1));
			answer(200, HttpMethod.POST, TERMS + "/versions", publication(state, null).put("note", "Tajna beleška"), AN_EDITOR);
			clock.moveTo(start);

			JsonNode version = answer(200, HttpMethod.GET, TERMS + "/versions", null, AN_EDITOR).get(0);
			Instant at = Instant.parse(version.path("publishedAt").asString());
			assertThat(version.path("validFrom").asString()).isEqualTo(at.atZone(ZoneId.of("Europe/Belgrade")).toLocalDate().toString());
			publishedBefore.add(at.isBefore(start.plusMillis(readings)));

			clock.moveTo(start.minusSeconds(60));
			String tomorrow = start.plusSeconds(60).atZone(ZoneId.of("Europe/Belgrade")).toLocalDate().toString();
			int number = published(PRIVACY, savedSaying(PRIVACY, "Izdanje " + readings, "Edition " + readings), tomorrow).path("number").asInt();
			clock.moveTo(start);
			clock.runBy(Duration.ofMillis(1));
			withdrawn.add(send(HttpMethod.DELETE, PRIVACY + "/versions/" + number, null, AN_EDITOR).getStatus());
			clock.moveTo(start);
		}

		assertThat(publishedBefore).contains(true, false);
		assertThat(withdrawn).contains(204, 409).doesNotContain(500);
		assertThat(output.getAll()).doesNotContain("Tajna beleška");
	}

	@Test
	void anEarlierVersionIsRestoredIntoTheDraftWithoutItsDateAndNothingIsPublished() throws Exception {
		JsonNode first = answer(200, HttpMethod.GET, TERMS + "/versions/1", null, AN_EDITOR);
		published(TERMS, savedSaying(TERMS, "Drugi", "Second"), null);
		String before = whatAVisitorReads("sr");
		ObjectNode asked = mapper.createObjectNode().put("number", 1).put("revision", 0);

		JsonNode restored = answer(200, HttpMethod.POST, TERMS + "/draft/restored", asked, ANOTHER_EDITOR);

		assertThat(restored.path("basedOn").asInt()).as("compared with the last version, which it would follow").isEqualTo(2);
		assertThat(restored.path("sections").get(1)).isEqualTo(first.path("sections").get(1));
		assertThat(texts(restored.path("datesTakenOut"), "line"))
				.containsExactly("Poslednja izmena: 21.11.2026.", "Last amended: 21.11.2026.");
		assertThat(texts(restored.path("changes"), "section")).containsExactly("s2");
		assertThat(restored.path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(whatAVisitorReads("sr")).isEqualTo(before);

		JsonNode refused = answer(409, HttpMethod.POST, TERMS + "/draft/restored", asked, AN_EDITOR);
		assertThat(refused.path("reason").asString()).as("the draft that stands is not thrown away unseen").isEqualTo("theDraftHasMovedOn");
		answer(404, HttpMethod.POST, TERMS + "/draft/restored", "{\"number\":7,\"revision\":0}", AN_EDITOR);

		for (String body : List.of("{", "{\"number\":1}", "{\"revision\":0}")) {
			assertThat(answer(400, HttpMethod.POST, TERMS + "/draft/restored", body, AN_EDITOR).path("reason").asString())
					.isEqualTo("theFormIsNotComplete");
		}

		assertThat(published(TERMS, restored, null).path("number").asInt()).isEqualTo(3);
	}

	@Test
	void aDraftIsThrownAwayAndTheOtherPagesDraftIsNot() throws Exception {
		JsonNode other = savedSaying(PRIVACY, "Drugi nacrt", "The other draft");
		JsonNode state = savedSaying(TERMS, "Nacrt", "Draft");

		answer(204, HttpMethod.DELETE, TERMS + "/draft/" + state.path("revision"), null, AN_EDITOR);

		assertThat(draftOf(TERMS).path("revision").asLong()).isZero();
		assertThat(draftOf(PRIVACY)).isEqualTo(other);
		answer(404, HttpMethod.DELETE, TERMS + "/draft/" + state.path("revision"), null, AN_EDITOR);
	}

	@Test
	void theDraftOfSomebodyWhoLostTheRightOrTheAccountIsFinishedByAnother() throws Exception {
		JsonNode state = savedSaying(TERMS, "Započela Jelena", "Begun by Jelena");
		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)").param(AN_EDITOR).update();

		answer(404, HttpMethod.GET, TERMS + "/draft", null, AN_EDITOR);
		assertThat(answer(200, HttpMethod.GET, TERMS + "/draft", null, ANOTHER_EDITOR)).isEqualTo(state);

		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(AN_EDITOR).update();
		db.sql("delete from account where email = ?").param(AN_EDITOR).update();

		assertThat(answer(200, HttpMethod.GET, TERMS + "/draft", null, ANOTHER_EDITOR)).isEqualTo(state);
		answer(200, HttpMethod.POST, TERMS + "/versions", publication(state, null), ANOTHER_EDITOR);
		assertThat(whatAVisitorReads("sr")).contains("Započela Jelena");
		assertThat(answer(200, HttpMethod.GET, TERMS + "/versions", null, ANOTHER_EDITOR).get(0).path("publishedBy").asString())
				.isEqualTo("Marko Drugi");
	}

	@Test
	void theFourPagesSayHowEachOfThemStands() throws Exception {
		published(TERMS, savedSaying(TERMS, "Od juna", "From June"), "2027-06-01");
		ObjectNode form = form(draftOf(PRIVACY));
		write(form, 0, "sr", "Samo srpski");
		write(form, 1, "sr", "I ovde");
		form.path("sections").forEach(section -> ((ObjectNode) section).put("englishRead", "no"));
		JsonNode draft = saved(PRIVACY, form, ANOTHER_EDITOR);

		JsonNode standing = answer(200, HttpMethod.GET, "standing", null, AN_EDITOR);

		assertThat(texts(standing, "slug")).containsExactly(PRIVACY, TERMS, "rec-predsednika", "pravilnik");
		assertThat(standing.get(3).path("articles").asInt()).isEqualTo(68);
		assertThat(standing.get(3).path("sections").asInt()).isEqualTo(19);
		assertThat(standing.get(3).path("title").asString()).isEqualTo("Opšti pravilnik Balkanske trkačke lige za sezonu 2027");
		assertThat(standing.get(3).path("draft").isNull() && standing.get(3).path("scheduled").isNull()).isTrue();
		assertThat(standing.get(1).path("inForce").path("number").asInt()).isEqualTo(1);
		assertThat(standing.get(1).path("scheduled").path("number").asInt()).isEqualTo(2);
		assertThat(standing.get(1).path("scheduled").path("validFrom").asString()).isEqualTo("2027-06-01");
		assertThat(standing.get(1).path("draft").isNull()).isTrue();

		JsonNode brief = standing.get(0).path("draft");
		assertThat(brief.path("revision")).isEqualTo(draft.path("revision"));
		assertThat(brief.path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(brief.path("changed").asInt()).as("the two that were written, and not the one that lost its date").isEqualTo(2);
		assertThat(brief.path("englishToReview").asInt()).isEqualTo(2);
		assertThat(brief.path("behind").asBoolean()).isFalse();

		published(TERMS, savedSaying(TERMS, "Od jula", "From July"), "2027-07-01");
		ObjectNode old = form(draftOf(TERMS));
		old.put("basedOn", 1);
		saved(TERMS, old, AN_EDITOR);
		assertThat(answer(200, HttpMethod.GET, "standing", null, AN_EDITOR).get(1).path("draft").path("behind").asBoolean()).isTrue();
	}

	private void refused(String reason, Consumer<ObjectNode> broken) throws Exception {
		ObjectNode form = form(draftOf(TERMS));
		broken.accept(form);

		assertThat(answer(400, HttpMethod.PUT, TERMS + "/draft", form, AN_EDITOR).path("reason").asString()).isEqualTo(reason);
		assertThat(draftOf(TERMS).path("revision").asLong()).as("nothing was saved").isZero();
	}

	private static ObjectNode second(ObjectNode form) {
		return (ObjectNode) form.path("sections").get(1);
	}

	@Test
	void aBodyThatIsNotADraftIsRefused(CapturedOutput output) throws Exception {
		String incomplete = "theFormIsNotComplete";

		assertThat(answer(400, HttpMethod.PUT, TERMS + "/draft", "{", AN_EDITOR).path("reason").asString()).isEqualTo(incomplete);
		refused(incomplete, form -> form.remove("revision"));
		refused(incomplete, form -> form.remove("basedOn"));
		refused(incomplete, form -> form.put("basedOn", 9));
		refused(incomplete, form -> form.remove("title"));
		refused(incomplete, form -> form.remove("sections"));
		refused(incomplete, form -> ((ArrayNode) form.path("sections")).insertNull(1));
		refused(incomplete, form -> second(form).remove("key"));
		refused(incomplete, form -> second(form).put("key", "S 2"));
		refused(incomplete, form -> second(form).put("key", "s1"));
		refused(incomplete, form -> second(form).put("gallery", "statute"));
		refused(incomplete, form -> second(form).remove("englishRead"));
		refused(incomplete, form -> second(form).putNull("englishRead"));
		refused(incomplete, form -> second(form).put("englishRead", "SAID"));
		refused(incomplete, form -> second(form).put("englishRead", "written"));
		refused(incomplete, form -> second(form).put("englishRead", true));
		refused(incomplete, form -> ((ObjectNode) second(form).path("sr")).put("body", "TAJNA \ud83d"));
		refused(incomplete, form -> ((ObjectNode) second(form).path("en")).put("heading", "TAJNA \ude00"));

		assertThat(output.getAll()).doesNotContain("TAJNA");
	}

	@Test
	void theCeilingsAreInCharactersAndTheLastOneThatFitsIsTaken() throws Exception {
		refused("theHeadingIsTooLong", form -> ((ObjectNode) second(form).path("en")).put("heading", "š".repeat(151)));
		refused("theHeadingIsTooLong", form -> ((ObjectNode) form.path("title")).put("sr", "š".repeat(151)));
		refused("theSectionIsTooLong", form -> ((ObjectNode) second(form).path("en")).put("body", "š".repeat(20_001)));
		refused("thereAreTooManySections", form -> many(form, 61, 0));
		refused("thePageIsTooLong", form -> many(form, 11, 20_000));

		ObjectNode full = form(draftOf(TERMS));
		many(full, 10, 20_000);
		((ObjectNode) full.path("sections").get(0).path("sr")).put("heading", "😀".repeat(150));
		assertThat(saved(TERMS, full, AN_EDITOR).path("sections")).hasSize(10);
	}

	private void many(ObjectNode form, int sections, int characters) {
		ArrayNode all = form.putArray("sections");

		for (int one = 0; one < sections; one++) {
			all.addObject().put("key", "n" + one).put("englishRead", "no").putObject("sr").put("heading", "N").put("body", "a".repeat(characters));
		}
	}

	@Test
	void whatIsLeftOutOfADraftIsEmptyAndUnfinishedIsWhatADraftMayBe() throws Exception {
		JsonNode state = answer(200, HttpMethod.PUT, TERMS + "/draft",
				"{\"revision\":0,\"basedOn\":1,\"title\":{},\"sections\":[{\"key\":\"nova-1\",\"englishRead\":\"no\",\"sr\":{\"heading\":\"Samo naslov\"}}]}", AN_EDITOR);

		assertThat(state.path("title").path("en").asString("-")).isEmpty();
		assertThat(state.path("sections").get(0).path("en").path("body").asString("-")).isEmpty();
		assertThat(state.path("sections").get(0).path("englishOrigin").asString()).isEqualTo("person");
		assertThat(texts(state.path("refusals"), "what")).contains("theTitleIsEmpty", "theSectionIsEmpty");
	}

	@Test
	void noWordOfADraftIsWrittenInTheLog(CapturedOutput output) throws Exception {
		JsonNode state = savedSaying(TERMS, "KVASAC na srpskom [x](nigde)", "KVASAC in English");
		answer(409, HttpMethod.PUT, TERMS + "/draft", form(draftOf(TERMS)).put("revision", 0), AN_EDITOR);
		answer(400, HttpMethod.POST, TERMS + "/versions", publication(state, null), AN_EDITOR);
		answer(400, HttpMethod.PUT, TERMS + "/draft", "{\"title\":\"KVASAC\", ", AN_EDITOR);
		answer(404, HttpMethod.PUT, TERMS + "/draft", form(state), A_MEMBER);

		assertThat(output.getAll()).doesNotContain("KVASAC");
	}
}
