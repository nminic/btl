package com.btl.portal.web;

import com.btl.portal.domain.page.PageDraftChecks;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.page.EditsOfBoxes;
import com.btl.portal.domain.page.PageBoxes;
import com.btl.portal.domain.page.PageOutline;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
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
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * THE WRITTEN PAGES EDITED BOX BY BOX, {@code ?as=boxes}: what the screen is told and sends, what a reader gets of it, and
 * that a draft written in one form is opened, saved and published in the other. That nothing changed for whoever asks
 * without it is held by {@link PageWriteApiTest} and {@link ThePagesAnswerAsTheyDidBeforeVersionsTest}, which did not change.
 *
 * <p>The texts are the ones the migrations wrote. The box a case is about is never the first, and beside an article that
 * is added there is always one of the version with the same words around it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, PageWriteApiTest.TheClockTheseCasesUse.class })
@Transactional
class PageBoxesApiTest {

	private static final Instant NOON = Instant.parse("2027-05-04T10:00:00Z");

	private static final String RULEBOOK = "pravilnik";

	private static final String TERMS = "uslovi-koriscenja";

	private static final String BOXES = "?as=boxes";

	private static final String AN_EDITOR = "urednica-boksova@primer.rs";

	private static final String A_MEMBER = "clan-boksova@primer.rs";

	private static final String NEW = "0b8f2f8e-7f0c-4d7e-9a11-1f2f3a4b5c6d";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private PageWriteApiTest.AClockTheCaseMoves clock;

	@Autowired
	private PagesInBoxes inBoxes;

	@Autowired
	private PageVersions versions;

	private String editor;

	private String member;

	@BeforeEach
	void theDayAndThePeople() {
		clock.moveTo(NOON);
		editor = account(AN_EDITOR, "moderator");
		member = account(A_MEMBER, "competitor");
		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?), 'entity:pages')")
				.param(AN_EDITOR).update();
	}

	private String account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values ('Jelena', 'Urednica', ?,"
				+ " (select id from role where code = ?), timestamptz '2026-09-02 10:00:00+00')").params(email, role).update();
		SecretToken session = SecretToken.fresh();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(NOON.minus(Duration.ofDays(1))), Timestamp.from(NOON),
						Timestamp.from(NOON.plus(SessionLife.LASTS))).update();

		return session.secret();
	}

	private MockHttpServletResponse send(HttpMethod method, String address, Object body, String session) throws Exception {
		MockHttpServletRequestBuilder asks = request(method, "/api/pages" + address).with(csrf());

		if (body != null) {
			asks.contentType(MediaType.APPLICATION_JSON).content(body instanceof String text ? text : mapper.writeValueAsString(body));
		}

		if (session != null) {
			asks.cookie(new Cookie(SessionCookie.NAME, session));
		}

		MockHttpServletResponse answered = http.perform(asks).andReturn().getResponse();
		answered.setCharacterEncoding("UTF-8");

		return answered;
	}

	private JsonNode answer(int status, HttpMethod method, String address, Object body) throws Exception {
		MockHttpServletResponse answered = send(method, "/" + address, body, editor);
		assertThat(answered.getStatus()).as("%s %s answered %s", method, address, answered.getContentAsString()).isEqualTo(status);

		return mapper.readTree(answered.getContentAsString());
	}

	private JsonNode draft(String address) throws Exception {
		return answer(200, HttpMethod.GET, address, null);
	}

	/** What the screen sends back of a draft, by a writer who has read all the English. */
	private ObjectNode form(JsonNode state) {
		String what = state.has("boxes") ? "boxes" : "sections";
		ObjectNode form = mapper.createObjectNode();
		List.of("revision", "basedOn", "title", what).forEach(name -> form.set(name, state.path(name).deepCopy()));
		form.path(what).forEach(one -> ((ObjectNode) one).put("englishRead", "said"));

		return form;
	}

	private ObjectNode box(String key, String level, String title, String sr, String en) {
		ObjectNode box = mapper.createObjectNode().put("key", key).put("level", level).put("englishRead", "said");
		box.putObject("sr").put("heading", title).put("body", sr);
		box.putObject("en").put("heading", title + " in English").put("body", en);

		return box;
	}

	private static ObjectNode the(JsonNode state, String key) {
		return (ObjectNode) IntStream.range(0, state.path("boxes").size()).mapToObj(at -> state.path("boxes").get(at))
				.filter(box -> box.path("key").asString().equals(key)).findFirst().orElseThrow();
	}

	private static List<String> texts(JsonNode array, String field) {
		List<String> all = new ArrayList<>();
		array.forEach(one -> all.add(one.path(field).asString()));

		return all;
	}

	/** The rulebook with an article after its eleventh that refers to the twelfth of the version. */
	private ObjectNode withOneAfterTheEleventh() throws Exception {
		ObjectNode form = form(draft(RULEBOOK + "/draft" + BOXES));
		int at = texts(form.path("boxes"), "key").indexOf("clan-11") + 1;
		((ArrayNode) form.path("boxes")).insert(at, box(NEW, "article", "Povraćaj članarine", "Vidi član [[#clan-12]].", "See Article [[#clan-12]]."));

		return form;
	}

	private ObjectNode publication(JsonNode state) {
		return mapper.createObjectNode().put("revision", state.path("revision").asLong()).put("validFrom", "2027-05-04").put("note", "Razlog.");
	}

	private String article(int number, String language) throws Exception {
		return bodyOf(draftSections("sr".equals(language) ? "" : "?lang=en"), ("sr".equals(language) ? "### Član " : "### Article ") + number + ". ");
	}

	private JsonNode draftSections(String asked) throws Exception {
		JsonNode pages = mapper.readTree(send(HttpMethod.GET, asked, null, null).getContentAsString());

		for (JsonNode page : pages) {
			if (page.path("slug").asString().equals(RULEBOOK)) {
				return page.path("sections");
			}
		}

		throw new AssertionError("there is no rulebook");
	}

	/** From this heading of an article to the next one, in what a visitor reads. */
	private static String bodyOf(JsonNode sections, String heading) {
		String all = String.join("\n\n", texts(sections, "body"));
		int from = all.indexOf(heading);
		int to = all.indexOf("\n\n### ", from);

		return all.substring(from, to < 0 ? all.length() : to);
	}

	/** Before anything is typed the draft is the version: put together, it is what the screen of today gets, word for word. */
	@ParameterizedTest
	@CsvSource({ "pravilnik,87,68", "uslovi-koriscenja,11,0", "politika-privatnosti,7,0", "rec-predsednika,1,0" })
	void aDraftInBoxesBeginsAsTheVersionInForceAndSaysNothingIsDifferent(String slug, int boxes, int articles) throws Exception {
		JsonNode sections = draft(slug + "/draft");
		JsonNode state = draft(slug + "/draft" + BOXES);

		assertThat(state.path("boxes")).hasSize(boxes);
		assertThat(texts(state.path("boxes"), "level").stream().filter("article"::equals)).hasSize(articles);
		assertThat(state.path("sections")).isEqualTo(sections.path("sections"));
		List.of("revision", "basedOn", "latest", "savedAt", "savedBy", "title", "datesTakenOut", "suggestedFrom")
				.forEach(same -> assertThat(state.path(same)).as(same).isEqualTo(sections.path(same)));

		for (String empty : List.of("changes", "refusals", "warnings")) {
			assertThat(state.path(empty)).as(empty).isEmpty();
		}

		assertThat(state.path("renumbered").path("boxes")).isEmpty();
		assertThat(state.path("renumbered").path("references")).isEmpty();
		assertThat(state.path("boxes").get(0).path("number").isNull()).isEqualTo(slug.equals("rec-predsednika"));
		assertThat(PageBoxes.isNumbered(slug)).as("a page has a history and a signature together").isEqualTo(PageHistoryApi.PAGES_WITH_A_HISTORY.contains(slug));
	}

	@Test
	void aBoxSaysWhatItIsAndWhatNumberThePortalGivesIt() throws Exception {
		JsonNode state = draft(RULEBOOK + "/draft" + BOXES);
		ObjectNode twelfth = the(state, "clan-12");

		assertThat(twelfth.propertyNames()).containsExactly("key", "level", "number", "gallery", "sr", "en", "englishReviewed", "englishOrigin");
		assertThat(twelfth.path("level").asString()).isEqualTo("article");
		assertThat(twelfth.path("number").asInt()).isEqualTo(12);
		assertThat(twelfth.path("sr").path("heading").asString()).isNotEmpty().doesNotContain("12");
		assertThat(twelfth.path("sr").path("body").asString()).doesNotContain("###");
		assertThat(the(state, "clan-11").path("gallery").asString()).isEqualTo("prices");
		assertThat(state.path("boxes").get(0).path("level").asString()).isEqualTo("section");
		assertThat(state.path("boxes").get(0).path("number").asInt()).isEqualTo(1);
		assertThat(String.join("", texts(state.path("boxes"), "key"))).contains("clan-68");
	}

	/** The whole of it: typed, saved, told, published, read, and begun again. */
	@Test
	void anArticleAddedInTheMiddleIsPublishedWithEveryNumberMovedAndTheNextDraftHasTheSameBoxes() throws Exception {
		String twelfth = article(12, "sr");
		String others = String.join("", texts(mapper.readTree(send(HttpMethod.GET, "/" + TERMS + "/draft", null, editor).getContentAsString()).path("sections"), "heading"));
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh());

		assertThat(texts(saved.path("changes"), "section")).containsExactly(NEW);
		assertThat(texts(saved.path("changes"), "what")).containsExactly("new");
		assertThat(saved.path("renumbered").path("boxes")).hasSize(57);
		assertThat(saved.path("renumbered").path("boxes").get(0)).isEqualTo(mapper.readTree("{\"key\":\"clan-12\",\"was\":12,\"is\":13}"));
		assertThat(saved.path("renumbered").path("references")).hasSize(14);
		assertThat(saved.path("refusals")).isEmpty();
		assertThat(the(saved, NEW).path("number").asInt()).isEqualTo(12);
		assertThat(the(saved, "clan-12").path("number").asInt()).isEqualTo(13);
		assertThat(draft(RULEBOOK + "/draft" + BOXES)).as("read again it is what was saved").isEqualTo(saved);
		assertThat(standing().path("draft").path("changed").asInt()).as("one box, whatever it did to the numbers").isEqualTo(1);

		JsonNode published = answer(200, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(saved));
		assertThat(published.path("number").asInt()).isEqualTo(2);

		assertThat(article(12, "sr")).isEqualTo("### Član 12. Povraćaj članarine\n\nVidi član 13.");
		assertThat(article(12, "en")).isEqualTo("### Article 12. Povraćaj članarine in English\n\nSee Article 13.");
		assertThat(article(13, "sr")).isEqualTo(twelfth.replace("### Član 12.", "### Član 13."));
		assertThat(texts(draftSections(""), "body").getLast()).contains("---\n\nSportsko udruženje BTL");
		assertThat(String.join("", texts(draft(TERMS + "/draft").path("sections"), "heading"))).isEqualTo(others);

		JsonNode next = draft(RULEBOOK + "/draft" + BOXES);
		assertThat(next.path("basedOn").asInt()).isEqualTo(2);
		assertThat(next.path("changes")).isEmpty();
		assertThat(next.path("boxes")).isEqualTo(saved.path("boxes"));
		assertThat(next.path("sections")).isEqualTo(saved.path("sections"));

		JsonNode again = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, form(next));
		assertThat(answer(400, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(again)).path("reason").asString()).isEqualTo("nothingIsDifferent");
	}

	private JsonNode standing() throws Exception {
		for (JsonNode page : draft("standing")) {
			if (page.path("slug").asString().equals(RULEBOOK)) {
				return page;
			}
		}

		throw new AssertionError("there is no rulebook");
	}

	/** Every version there is, with what is remembered of it and without, and both as they were. */
	@Test
	void anyVersionIsReadInBoxesAndTheOneOfTodayInSectionsAsItWas() throws Exception {
		JsonNode first = draft(RULEBOOK + "/versions/1");
		answer(200, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh())));

		JsonNode one = draft(RULEBOOK + "/versions/1" + BOXES);
		JsonNode two = draft(RULEBOOK + "/versions/2" + BOXES);

		assertThat(one.path("boxes")).hasSize(87);
		assertThat(one.path("title")).isEqualTo(first.path("title"));
		assertThat(one.path("version").path("number").asInt()).isEqualTo(1);
		assertThat(two.path("boxes")).hasSize(88);
		assertThat(the(two, NEW).path("sr").path("body").asString()).isEqualTo("Vidi član [[#clan-12]].");
		assertThat(the(two, "clan-68")).isEqualTo(the(one, "clan-68").put("number", 69));
		assertThat(draft(RULEBOOK + "/versions/1").path("sections")).isEqualTo(first.path("sections"));
		assertThat(db.sql("select count(*) filter (where s.outline is null) || ' ' || count(*) filter (where s.outline is not null)"
						+ " from page_version_section s join page_version v on v.id = s.version_id join static_page p on p.id = v.page_id where p.slug = ?")
				.param(RULEBOOK).query(String.class).single()).isEqualTo("19 19");
	}

	/** A window left open from before, or a draft that stood on the day the boxes came. */
	@Test
	void aDraftWrittenSectionBySectionIsOpenedInBoxes() throws Exception {
		ObjectNode form = form(draft(RULEBOOK + "/draft"));
		ObjectNode serbian = (ObjectNode) form.path("sections").get(3).path("sr");
		serbian.put("body", serbian.path("body").asString().replace("### Član 11.", "### Član 11. Potpuno nov\n\nVidi član 12.\n\n### Član 12."));
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft", form);
		JsonNode boxes = draft(RULEBOOK + "/draft" + BOXES);

		assertThat(boxes.path("revision")).isEqualTo(saved.path("revision"));
		assertThat(boxes.path("savedBy")).isEqualTo(saved.path("savedBy")).isNotNull();
		assertThat(boxes.path("boxes")).hasSize(88);
		assertThat(texts(boxes.path("boxes"), "key").stream().filter(key -> key.startsWith("c-"))).hasSize(1);
		assertThat(texts(boxes.path("boxes"), "key")).contains("clan-11", "clan-12", "clan-68");
		assertThat(draft(RULEBOOK + "/draft" + BOXES)).as("the same keys until it is saved").isEqualTo(boxes);
		assertThat(draft(RULEBOOK + "/draft")).as("reading it in boxes changed nothing").isEqualTo(saved);

		JsonNode kept = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, form(boxes));
		assertThat(kept.path("boxes").size()).isEqualTo(88);
		assertThat(texts(kept.path("boxes"), "key")).isEqualTo(texts(boxes.path("boxes"), "key"));
	}

	/** Whichever form it was written in and whichever it is opened in, what nobody read stays unread and stops it. */
	@ParameterizedTest
	@ValueSource(booleans = { false, true })
	void anEnglishNobodyReadIsStillUnreadInTheOtherForm(boolean writtenInBoxes) throws Exception {
		String written = TERMS + "/draft" + (writtenInBoxes ? BOXES : "");
		String opened = TERMS + "/draft" + (writtenInBoxes ? "" : BOXES);
		ObjectNode form = form(draft(written));
		ObjectNode third = (ObjectNode) form.path(writtenInBoxes ? "boxes" : "sections").get(2);
		((ObjectNode) third.path("en")).put("body", "An English nobody has read.");
		third.put("englishRead", "no");
		answer(200, HttpMethod.PUT, written, form);

		JsonNode other = draft(opened);
		JsonNode its = other.path(writtenInBoxes ? "sections" : "boxes");

		assertThat(IntStream.range(0, its.size()).filter(at -> !its.get(at).path("englishReviewed").asBoolean())
				.mapToObj(at -> its.get(at).path("key").asString()).toList())
				.containsExactly(third.path("key").asString());

		JsonNode refused = answer(400, HttpMethod.POST, TERMS + "/versions" + (writtenInBoxes ? "" : BOXES), publication(other));
		assertThat(refused.path("refusals").toString()).contains(PageDraftChecks.THE_ENGLISH_WAS_NOT_REVIEWED,
				third.path("key").asString());
	}

	/** The screen of today opens, saves and publishes what somebody wrote in boxes, and the articles keep their keys. */
	@Test
	void aDraftWrittenInBoxesIsOpenedAndPublishedByTheScreenOfToday() throws Exception {
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh());
		JsonNode sections = draft(RULEBOOK + "/draft");

		assertThat(sections.has("boxes")).isFalse();
		assertThat(sections.path("sections")).isEqualTo(saved.path("sections"));
		assertThat(sections.path("refusals")).isEmpty();
		answer(200, HttpMethod.POST, RULEBOOK + "/versions", publication(saved));
		assertThat(texts(draft(RULEBOOK + "/versions/2" + BOXES).path("boxes"), "key")).isEqualTo(texts(saved.path("boxes"), "key"));
	}

	/** Typed whole, with every number behind it written by hand: the articles are still the ones they were. */
	@Test
	void whatIsPublishedSectionBySectionRemembersWhichArticleIsWhich() throws Exception {
		JsonNode begun = draft(RULEBOOK + "/draft");
		answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh());
		ObjectNode typed = form(draft(RULEBOOK + "/draft"));
		assertThat(typed.path("sections")).isNotEqualTo(form(begun).path("sections"));

		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft", typed);
		JsonNode opened = draft(RULEBOOK + "/draft" + BOXES);
		assertThat(the(opened, "clan-68").path("number").asInt()).as("the draft knows them by the version it is from").isEqualTo(69);
		assertThat(texts(opened.path("boxes"), "key")).doesNotContain("clan-69");
		answer(200, HttpMethod.POST, RULEBOOK + "/versions", publication(saved));
		assertThat(draft(RULEBOOK + "/versions/2").path("sections")).isEqualTo(saved.path("sections"));

		JsonNode two = draft(RULEBOOK + "/versions/2" + BOXES);
		List<String> keys = texts(two.path("boxes"), "key");
		String added = keys.stream().filter(key -> key.startsWith("c-")).findFirst().orElseThrow();
		assertThat(keys).hasSize(88).doesNotContain("clan-69");
		assertThat(the(two, added).path("number").asInt()).isEqualTo(12);
		assertThat(the(two, "clan-68").path("number").asInt()).isEqualTo(69);
	}

	@Test
	void anEarlierVersionIsRestoredInBoxes() throws Exception {
		JsonNode begun = draft(RULEBOOK + "/draft" + BOXES);
		answer(200, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh())));
		JsonNode restored = answer(200, HttpMethod.POST, RULEBOOK + "/draft/restored" + BOXES, mapper.createObjectNode().put("revision", 0).put("number", 1));

		assertThat(restored.path("basedOn").asInt()).isEqualTo(2);
		assertThat(restored.path("boxes")).isEqualTo(begun.path("boxes"));
		assertThat(texts(restored.path("changes"), "section")).containsExactly(NEW);
		assertThat(texts(restored.path("changes"), "what")).containsExactly("deleted");
		/* The rulebook had no line of a last change; the terms have one, and it is said that it went. */
		JsonNode terms = answer(200, HttpMethod.POST, TERMS + "/draft/restored" + BOXES, mapper.createObjectNode().put("revision", 0).put("number", 1));
		assertThat(texts(terms.path("datesTakenOut"), "line")).containsExactly("Poslednja izmena: 21.11.2026.", "Last amended: 21.11.2026.");
	}

	/** Two references side by side, or a digit beside one: it is a draft, and no version of it. */
	@ParameterizedTest
	@CsvSource({ "[[#s5]][[#s6]],56", "[[#s5]]0,50" })
	void aReferenceThatRunsIntoANumberIsKeptAsADraftAndNotPublished(String typed, String read) throws Exception {
		ObjectNode form = form(draft(TERMS + "/draft" + BOXES));
		((ObjectNode) the(form, "s3").path("sr")).put("body", "Vidi " + typed + " ovde.");
		JsonNode saved = answer(200, HttpMethod.PUT, TERMS + "/draft" + BOXES, form);

		assertThat(saved.path("refusals")).isEqualTo(mapper.readTree("[{\"what\":\"theReferenceRunsIntoANumber\",\"section\":\"s3\",\"language\":\"sr\",\"detail\":\"s5\"}]"));
		assertThat(saved.path("sections").get(2).path("sr").path("body").asString()).isEqualTo("Vidi " + read + " ovde.");
		assertThat(the(draft(TERMS + "/draft" + BOXES), "s3").path("sr").path("body").asString()).isEqualTo("Vidi " + typed + " ovde.");
		answer(400, HttpMethod.POST, TERMS + "/versions" + BOXES, publication(saved));
		answer(400, HttpMethod.POST, TERMS + "/versions", publication(saved));
	}

	/**
	 * A version that has one all the same, and one whose remembered places are of another text. No row of a version can be
	 * changed, so each of the ways out of it has to stay open: the next draft, the version itself, one before it put back,
	 * and what the screen of today publishes after it.
	 */
	@ParameterizedTest
	@CsvSource({ "[[#s5]][[#s6]],true", "[[#s5]]0,true", "[[#s5]] i [[#s6]],false" })
	void aVersionIsReadWhateverIsRememberedOfIt(String typed, boolean asWritten) throws Exception {
		long page = db.sql("select id from static_page where slug = ?").param(TERMS).query(Long.class).single();
		PageBoxes first = inBoxes.of(TERMS, versions.latest(page)).boxes();
		PageBoxes.Composed composed = new PageBoxes(TERMS, new PageText(first.text().title(), first.text().sections().stream()
				.map(one -> !one.key().equals("s3") ? one : new PageText.Section("s3", null, new PageText.Words(one.sr().heading(), "Vidi " + typed + " ovde."),
						one.en(), true, PageText.BY_A_PERSON)).toList()), first.articles()).composed();
		List<PageOutline> outlines = asWritten ? composed.outlines() : composed.outlines().reversed();
		versions.write(page, composed.text(), outlines, new PageVersions.Published(NOON, db.sql("select id from account where email = ?")
				.param(AN_EDITOR).query(Long.class).single(), "Jelena Urednica", LocalDate.of(2027, 5, 4), null, false));

		String expected = asWritten ? "Vidi " + typed + " ovde." : "Vidi 5 i 6 ovde.";
		JsonNode next = draft(TERMS + "/draft" + BOXES);
		assertThat(the(next, "s3").path("sr").path("body").asString()).isEqualTo(expected);
		assertThat(next.path("changes")).isEmpty();
		assertThat(next.path("sections")).as("nothing of the text is another").isEqualTo(draft(TERMS + "/draft").path("sections"));
		assertThat(the(draft(TERMS + "/versions/2" + BOXES), "s3").path("sr").path("body").asString()).isEqualTo(expected);

		JsonNode back = answer(200, HttpMethod.POST, TERMS + "/draft/restored" + BOXES, mapper.createObjectNode().put("revision", 0).put("number", 1));
		ObjectNode old = form(draft(TERMS + "/draft"));
		((ObjectNode) old.path("sections").get(4).path("sr")).put("body", "Otkucano po starom.");
		assertThat(back.path("revision")).isEqualTo(old.path("revision"));
		answer(200, HttpMethod.POST, TERMS + "/versions", publication(answer(200, HttpMethod.PUT, TERMS + "/draft", old)));
		assertThat(draft(TERMS + "/versions/3" + BOXES).path("boxes")).hasSize(11);
	}

	@Test
	void whatCannotStandIsKeptAsADraftAndRefusedByTheKeyOfItsBox() throws Exception {
		ObjectNode form = form(draft(TERMS + "/draft" + BOXES));
		((ArrayNode) form.path("boxes")).add(box(NEW, "section", "Nov odeljak", "Vidi [[#s77]].", "See [[#s2]]."));
		JsonNode saved = answer(200, HttpMethod.PUT, TERMS + "/draft" + BOXES, form);

		assertThat(saved.path("refusals")).isEqualTo(mapper.readTree("[{\"what\":\"theReferenceLeadsNowhere\",\"section\":\"" + NEW + "\",\"language\":\"sr\",\"detail\":\"s77\"}]"));
		assertThat(texts(saved.path("warnings"), "what")).containsExactly("theLanguagesReferToDifferentBoxes");
		assertThat(saved.path("sections").get(11).path("sr").path("body").asString()).isEqualTo("Vidi ?.\n\n---\n\nSportsko udruženje BTL");

		JsonNode refused = answer(400, HttpMethod.POST, TERMS + "/versions" + BOXES, publication(saved));
		assertThat(refused.toString()).contains("theReferenceLeadsNowhere").contains(NEW);
	}

	/** The one article that may change during the season, and any other, without a word on why. */
	@ParameterizedTest
	@CsvSource({ "clan-58,200", "clan-57,400" })
	void theRulebookAsksForAReasonByTheKeyOfTheArticle(String key, int status) throws Exception {
		ObjectNode form = form(draft(RULEBOOK + "/draft" + BOXES));
		((ObjectNode) the(form, key).path("sr")).put("body", "Nagrade su druge.");
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, form);
		ObjectNode publication = publication(saved);
		publication.remove("note");
		JsonNode answered = answer(status, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication);

		assertThat(saved.path("suggestedFrom").asString()).isEqualTo(status == 200 ? "2027-05-04" : "2028-01-01");
		assertThat(answered.path("reason").asString()).isEqualTo(status == 200 ? "" : "theRulebookNeedsAReason");
		assertThat(status == 400 || answered.path("warnings").isEmpty()).isTrue();
	}

	/** The day asked about is the day the warnings are for. */
	@Test
	void aDraftInBoxesIsAskedAboutForAnotherDay() throws Exception {
		ObjectNode form = form(draft(RULEBOOK + "/draft" + BOXES));
		((ObjectNode) the(form, "clan-57").path("sr")).put("body", "Drugi tekst.");
		answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, form);

		assertThat(texts(draft(RULEBOOK + "/draft" + BOXES).path("warnings"), "what")).contains("theRulebookChangesDuringItsSeason");
		assertThat(texts(draft(RULEBOOK + "/draft" + BOXES + "&validFrom=2028-01-01").path("warnings"), "what")).doesNotContain("theRulebookChangesDuringItsSeason");
	}

	/** As {@link PageWriteApiTest} asks it of sections: the longest text there may be, of what takes the most to read here.
	 *  A machine that runs other tests beside it takes two seconds for the slowest; what grows with the square takes minutes. */
	@ParameterizedTest
	@ValueSource(strings = { " ", "\n", "\n * ", "[[#clan-1]] ", "[[#nema]] ", "članu 5 ", "\n### Član 5. a", "Sportsko udruženje BTL\n", "\n### ", "[[#" })
	void theLargestDraftIsAnsweredInBothFormsInSeconds(String mark) throws Exception {
		String body = "a" + mark.repeat(19_980 / mark.length()) + "b";
		ObjectNode inSections = form(draft(RULEBOOK + "/draft"));
		ObjectNode form = form(draft(RULEBOOK + "/draft" + BOXES));

		for (ObjectNode one : List.of(form, inSections)) {
			ArrayNode all = one.putArray(one.has("boxes") ? "boxes" : "sections");

			for (int at = 0; at < 9; at++) {
				all.add(box("s" + (at + 1), "section", "Naslov", body, "Text."));
			}
		}

		isAnsweredInTime(HttpMethod.PUT, BOXES, form);
		isAnsweredInTime(HttpMethod.GET, BOXES, null);
		inSections.set("revision", isAnsweredInTime(HttpMethod.GET, "", null).path("revision"));
		isAnsweredInTime(HttpMethod.PUT, "", inSections);
		isAnsweredInTime(HttpMethod.GET, BOXES, null);
	}

	private JsonNode isAnsweredInTime(HttpMethod method, String asked, Object body) throws Exception {
		long from = System.nanoTime();
		MockHttpServletResponse answered = send(method, "/" + RULEBOOK + "/draft" + asked, body, editor);
		Duration took = Duration.ofNanos(System.nanoTime() - from);

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(took).as(method + asked).isLessThan(Duration.ofSeconds(5));

		return mapper.readTree(answered.getContentAsString());
	}

	private void refused(String slug, String reason, Consumer<ObjectNode> broken) throws Exception {
		ObjectNode form = form(draft(slug + "/draft" + BOXES));
		broken.accept(form);

		assertThat(answer(400, HttpMethod.PUT, slug + "/draft" + BOXES, form).path("reason").asString()).isEqualTo(reason);
		assertThat(draft(slug + "/draft" + BOXES).path("revision").asLong()).as("nothing was saved").isZero();
	}

	private static ArrayNode boxes(ObjectNode form) {
		return (ArrayNode) form.path("boxes");
	}

	@Test
	void boxesThePageCannotHaveAreRefused() throws Exception {
		String incomplete = "theFormIsNotComplete";

		assertThat(answer(400, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, "{").path("reason").asString()).isEqualTo(incomplete);
		refused(RULEBOOK, incomplete, form -> form.remove("boxes"));
		refused(RULEBOOK, incomplete, form -> form.set("sections", form.remove("boxes")));
		refused(RULEBOOK, incomplete, form -> boxes(form).insertNull(3));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").remove("level"));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").put("level", "chapter"));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").put("level", "section"));
		refused(RULEBOOK, incomplete, form -> the(form, "s4").put("level", "article"));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").put("key", "clan-6"));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").put("key", "clan-69"));
		refused(RULEBOOK, incomplete, form -> the(form, "clan-5").remove("key"));
		refused(RULEBOOK, incomplete, form -> boxes(form).insert(0, box(NEW, "article", "Pre svega", "a", "b")));
		refused(TERMS, incomplete, form -> boxes(form).add(box(NEW, "article", "Član", "a", "b")));
		refused(RULEBOOK, "theSectionIsTooLong", form -> ((ObjectNode) the(form, "clan-5").path("sr")).put("body", "š".repeat(20_001)));
		refused(RULEBOOK, "thereAreTooManySections", form -> more(form, "section", 42));
		refused(RULEBOOK, "thereAreTooManySections", form -> more(form, "article", 214));

		ObjectNode full = form(draft(RULEBOOK + "/draft" + BOXES));
		more(full, "section", 41);
		more(full, "article", 172);
		assertThat(answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, full).path("boxes")).hasSize(300);
	}

	private void more(ObjectNode form, String level, int many) {
		for (int one = 0; one < many; one++) {
			boxes(form).add(box(level + "-" + one, level, "Naslov " + one, "a", "b"));
		}
	}

	/** What it changes is said against the version it was written from, though another was published since. */
	@Test
	void aDraftFromAnOlderVersionIsMeasuredAgainstThatOne() throws Exception {
		ObjectNode fromTheFirst = form(draft(RULEBOOK + "/draft" + BOXES));
		answer(200, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, withOneAfterTheEleventh())));
		((ObjectNode) the(fromTheFirst, "clan-20").path("sr")).put("body", "Drugi tekst.");
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, fromTheFirst);

		assertThat(saved.path("basedOn").asInt()).isEqualTo(1);
		assertThat(saved.path("latest").asInt()).isEqualTo(2);
		assertThat(texts(saved.path("changes"), "section")).containsExactly("clan-20");
		assertThat(saved.path("renumbered").path("boxes")).isEmpty();
		assertThat(answer(409, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(saved)).path("reason").asString()).isNotEmpty();
	}

	/** As of a draft without sections: unfinished is what a draft is. */
	@Test
	void aDraftWithoutABoxIsKept() throws Exception {
		ObjectNode form = form(draft(TERMS + "/draft" + BOXES));
		form.putArray("boxes");
		JsonNode saved = answer(200, HttpMethod.PUT, TERMS + "/draft" + BOXES, form);

		assertThat(saved.path("boxes")).isEmpty();
		assertThat(saved.path("sections")).isEmpty();
		assertThat(texts(saved.path("changes"), "what")).hasSize(11).containsOnly("deleted");
	}

	/** An article taken out in the last version is put back under its key, because an older version has it. */
	@Test
	void anArticleOfAnOlderVersionIsPutBackUnderItsKey() throws Exception {
		ObjectNode without = form(draft(RULEBOOK + "/draft" + BOXES));
		int at = texts(boxes(without), "key").indexOf("clan-5");
		JsonNode fifth = boxes(without).remove(at);
		answer(200, HttpMethod.POST, RULEBOOK + "/versions" + BOXES, publication(answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, without)));

		ObjectNode with = form(draft(RULEBOOK + "/draft" + BOXES));
		assertThat(texts(boxes(with), "key")).doesNotContain("clan-5");
		boxes(with).insert(at, fifth);
		JsonNode saved = answer(200, HttpMethod.PUT, RULEBOOK + "/draft" + BOXES, with);

		assertThat(the(saved, "clan-5").path("number").asInt()).isEqualTo(5);
		assertThat(texts(saved.path("changes"), "what")).containsExactly("new");
	}

	@Test
	void boxesAreNotLookedAtWhereTheDraftIsSentInSections() throws Exception {
		ObjectNode form = form(draft(TERMS + "/draft"));
		form.putArray("boxes").insertNull(0);

		assertThat(answer(200, HttpMethod.PUT, TERMS + "/draft", form).path("sections")).hasSize(11);
	}

	@ParameterizedTest
	@ValueSource(strings = { "GET,/draft", "PUT,/draft", "POST,/draft/restored", "POST,/draft/translated", "POST,/versions", "GET,/versions/1" })
	void aFormThisServerDoesNotKnowIsRefusedAndTheRightIsAskedInBothForms(String asked) throws Exception {
		HttpMethod method = HttpMethod.valueOf(asked.split(",")[0]);
		String address = "/" + RULEBOOK + asked.split(",")[1];
		Object body = method == HttpMethod.GET ? null : "{}";

		for (String other : List.of("?as=box", "?as=")) {
			assertThat(send(method, address + other, body, editor).getStatus()).as(other).isEqualTo(400);
		}

		assertThat(send(method, address + BOXES, body, null).getStatus()).isEqualTo(401);
		assertThat(send(method, address + BOXES, body, member).getStatus()).isEqualTo(404);
		assertThat(send(method, "/nema-takve-strane" + asked.split(",")[1] + BOXES, body, editor).getStatus()).isEqualTo(404);
		assertThat(send(method, address + BOXES, body, editor).getStatus()).isNotIn(401, 404);
	}

	/** What the migrations wrote, headings of both languages too, under the same runs of edits as the fixtures. */
	@ParameterizedTest
	@CsvSource({ "pravilnik,150", "uslovi-koriscenja,150", "politika-privatnosti,150" })
	void theTextOfTheMigrationsComesApartAndTogetherWhateverIsDoneToIt(String slug, int runs) {
		PageVersions.Version first = versions.latest(db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).single());
		PageText written = versions.textOf(first.id());
		PageBoxes.Published apart = inBoxes.of(slug, first);

		assertThat(apart.boxes().composed().text()).isEqualTo(written.undated().text());
		assertThat(PageBoxes.of(slug, written, apart.boxes().composed().outlines(), null).boxes().composed().text()).isEqualTo(written.undated().text());
		EditsOfBoxes.hold(apart, runs, 2512);
	}
}
