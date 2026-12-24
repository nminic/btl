package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHAT ANYBODY READS OF THE VERSIONS OF THE RULEBOOK AND THE TWO LEGAL TEXTS.
 *
 * <p>Every answer about a list is compared whole, so a note, a name, a moment or a withdrawn version that found its way
 * into it is a difference and not something nobody looked for. The versions are of the terms; the privacy policy has
 * others of its own, on other days, so an answer about the wrong page is another answer. Each version has a note, a
 * publisher and a moment that say which one they are of.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, PageWriteApiTest.TheClockTheseCasesUse.class})
@Transactional
class PageHistoryApiTest {

	private static final String TERMS = "uslovi-koriscenja";

	private static final String PRIVACY = "politika-privatnosti";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private PageWriteApiTest.AClockTheCaseMoves clock;

	@BeforeEach
	void theDay() {
		clock.moveTo(Instant.parse("2027-05-04T10:00:00Z"));
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Jelena', 'Objavila', 'objavila@primer.rs',"
				+ " (select id from role where code = 'moderator'))").update();
	}

	/** A version as {@link PageWriteApi} writes one, with words that name it in both languages. */
	private void published(String slug, int number, String at, String validFrom) {
		String name = slug.substring(0, 5) + number;
		long page = db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).single();
		long account = db.sql("select id from account where email = 'objavila@primer.rs'").query(Long.class).single();
		long version = db.sql("insert into page_version (page_id, number, title, published_at, published_by, published_by_name,"
						+ " valid_from, note, material) values (?, ?, ?, ?, ?, 'Jelena Objavila', ?, ?, true) returning id")
				.params(page, number, "Naslov " + name, Timestamp.from(Instant.parse(at)), account, LocalDate.parse(validFrom),
						"Beleska " + name)
				.query(Long.class).single();
		long section = db.sql("insert into page_version_section (version_id, position, key, heading, body, gallery)"
						+ " values (?, 1, 'prva', ?, ?, 'prices') returning id")
				.params(version, "Sekcija " + name, "Reči " + name).query(Long.class).single();
		db.sql("insert into page_version_section (version_id, position, key, heading, body) values (?, 2, 'druga', 'Kraj', 'Kraj')")
				.param(version).update();

		if (number != 3) {
			db.sql("insert into page_version_translation (version_id, language, title) values (?, 'en', ?)")
					.params(version, "Title " + name).update();
			db.sql("insert into page_version_section_translation (section_id, language, heading, body, origin, follows_original)"
							+ " select id, 'en', ?, ?, 'person', true from page_version_section where version_id = ?")
					.params("Section " + name, "Words " + name, version).update();
		}

		assertThat(section).isPositive();
	}

	private void withdrawn(String slug, int number, String at) {
		db.sql("update page_version set withdrawn_at = ?, withdrawn_by = published_by, withdrawn_by_name = 'Marko Povukao'"
						+ " where number = ? and page_id = (select id from static_page where slug = ?)")
				.params(Timestamp.from(Instant.parse(at)), number, slug).update();
	}

	private MockHttpServletResponse asked(String address) throws Exception {
		MockHttpServletResponse answered = http.perform(get(address)).andReturn().getResponse();
		answered.setCharacterEncoding(StandardCharsets.UTF_8.name());

		return answered;
	}

	private JsonNode read(String address) throws Exception {
		MockHttpServletResponse answered = asked(address);

		assertThat(answered.getStatus()).as(address + " " + answered.getContentAsString()).isEqualTo(200);

		return mapper.readTree(answered.getContentAsString());
	}

	private JsonNode json(String said) {
		return mapper.readTree(said.replace('\'', '"'));
	}

	private static String row(int number, String standing, String from, String until) {
		return "{'number':" + number + ",'standing':'" + standing + "','inForceFrom':" + day(from) + ",'replacedOn':" + day(until) + "}";
	}

	private static String day(String day) {
		return day == null ? "null" : "'" + day + "'";
	}

	private JsonNode list(String... rows) {
		return json("[" + String.join(",", rows) + "]");
	}

	@Test
	void aPageThatNeverChangedHasTheOneVersion() throws Exception {
		for (String slug : PageHistoryApi.PAGES_WITH_A_HISTORY) {
			assertThat(read("/api/page-history/" + slug)).as(slug).isEqualTo(list(row(1, "inForce", null, null)));
		}
	}

	@Test
	void theVersionsAreListedByTheDayInBelgradeAndTheOneToComeIsAmongThem() throws Exception {
		published(PRIVACY, 2, "2027-02-02T10:00:00Z", "2027-02-03");
		published(TERMS, 2, "2027-03-01T10:00:00Z", "2027-03-05");
		published(TERMS, 3, "2027-05-04T09:00:00Z", "2027-06-01");

		assertThat(read("/api/page-history/" + TERMS)).isEqualTo(list(row(3, "announced", "2027-06-01", null),
				row(2, "inForce", "2027-03-05", "2027-06-01"), row(1, "past", null, "2027-03-05")));
		assertThat(read("/api/page-history/" + PRIVACY)).isEqualTo(list(row(2, "inForce", "2027-02-03", null),
				row(1, "past", null, "2027-02-03")));

		clock.moveTo(Instant.parse("2027-05-31T21:59:59Z"));
		assertThat(read("/api/page-history/" + TERMS).get(0).path("standing").asString()).isEqualTo("announced");
		assertThat(read("/api/page-versions/" + TERMS + "/3").path("standing").asString()).isEqualTo("announced");

		clock.moveTo(Instant.parse("2027-05-31T22:00:00Z"));
		assertThat(read("/api/page-history/" + TERMS)).isEqualTo(list(row(3, "inForce", "2027-06-01", null),
				row(2, "past", "2027-03-05", "2027-06-01"), row(1, "past", null, "2027-03-05")));
		assertThat(read("/api/page-versions/" + TERMS + "/3").path("standing").asString()).isEqualTo("inForce");
	}

	/**
	 * Neither listed nor read, and what stands before it is replaced by what came. Its number stays its own, so once a
	 * later one is published the list has a gap where it was.
	 */
	@Test
	void aWithdrawnVersionIsNeitherListedNorReadAndItsNumberIsMissing() throws Exception {
		published(TERMS, 2, "2027-05-01T10:00:00Z", "2027-06-01");
		withdrawn(TERMS, 2, "2027-05-02T10:00:00Z");
		assertThat(read("/api/page-history/" + TERMS)).isEqualTo(list(row(1, "inForce", null, null)));

		published(TERMS, 3, "2027-05-03T10:00:00Z", "2027-05-04");
		assertThat(read("/api/page-history/" + TERMS)).isEqualTo(list(row(3, "inForce", "2027-05-04", null),
				row(1, "past", null, "2027-05-04")));
		assertThat(asked("/api/page-versions/" + TERMS + "/2").getStatus()).isEqualTo(404);
	}

	/**
	 * Two for one day: published before it, the earlier never comes into force and is not said to have; published on the
	 * day itself, by the calendar in Belgrade, the earlier was in force until then.
	 */
	@Test
	void aVersionReplacedBeforeItsDayIsNotListedAndOneReplacedOnItIs() throws Exception {
		published(TERMS, 2, "2027-04-01T10:00:00Z", "2027-05-04");
		published(TERMS, 3, "2027-05-03T21:59:59Z", "2027-05-04");
		published(TERMS, 4, "2027-05-03T22:00:00Z", "2027-05-04");

		assertThat(read("/api/page-history/" + TERMS)).isEqualTo(list(row(4, "inForce", "2027-05-04", null),
				row(3, "past", "2027-05-04", "2027-05-04"), row(1, "past", null, "2027-05-04")));
		assertThat(asked("/api/page-versions/" + TERMS + "/2").getStatus()).isEqualTo(404);

		published(TERMS, 5, "2027-05-04T08:00:00Z", "2027-07-01");
		published(TERMS, 6, "2027-05-04T09:00:00Z", "2027-07-01");
		assertThat(read("/api/page-history/" + TERMS).get(0)).isEqualTo(json(row(6, "announced", "2027-07-01", null)));
		assertThat(read("/api/page-history/" + TERMS).get(1)).isEqualTo(json(row(4, "inForce", "2027-05-04", "2027-07-01")));
		assertThat(asked("/api/page-versions/" + TERMS + "/5").getStatus()).isEqualTo(404);
	}

	/** Whole in the language asked for or in the original, as the page itself; and nothing beside the words. */
	@Test
	void aVersionIsReadInTheLanguageItIsWholeInAndNothingIsSaidBesideItsWords() throws Exception {
		published(PRIVACY, 2, "2027-02-02T10:00:00Z", "2027-02-03");
		published(TERMS, 2, "2027-03-01T10:00:00Z", "2027-03-05");
		published(TERMS, 3, "2027-05-04T09:00:00Z", "2027-06-01");
		String second = "'number':2,'standing':'inForce','inForceFrom':'2027-03-05','replacedOn':'2027-06-01',";
		String serbian = "'title':'Naslov uslov2','language':'sr','sections':[{'heading':'Sekcija uslov2','body':'Reči uslov2',"
				+ "'gallery':'prices'},{'heading':'Kraj','body':'Kraj','gallery':null}]}";
		String english = "'title':'Title uslov2','language':'en','sections':[{'heading':'Section uslov2','body':'Words uslov2',"
				+ "'gallery':'prices'},{'heading':'Section uslov2','body':'Words uslov2','gallery':null}]}";

		assertThat(read("/api/page-versions/" + TERMS + "/2")).isEqualTo(json("{" + second + serbian));
		assertThat(read("/api/page-versions/" + TERMS + "/2?lang=sr")).isEqualTo(json("{" + second + serbian));
		assertThat(read("/api/page-versions/" + TERMS + "/2?lang=en")).isEqualTo(json("{" + second + english));
		assertThat(read("/api/page-versions/" + TERMS + "/3?lang=en")).as("announced, and never translated").isEqualTo(json(
				"{'number':3,'standing':'announced','inForceFrom':'2027-06-01','replacedOn':null,"
						+ serbian.replace("uslov2", "uslov3")));
	}

	/** The version in force says what the page says, by the same rule and in both languages. */
	@ParameterizedTest
	@ValueSource(strings = {"sr", "en"})
	void theVersionInForceSaysWhatThePageSays(String language) throws Exception {
		for (JsonNode page : read("/api/pages?lang=" + language)) {
			String slug = page.path("slug").asString();

			if (PageHistoryApi.PAGES_WITH_A_HISTORY.contains(slug)) {
				JsonNode version = read("/api/page-versions/" + slug + "/1?lang=" + language);

				List.of("title", "language", "sections").forEach(name -> assertThat(version.path(name).toString())
						.as(slug + " " + name).isEqualTo(page.path(name).toString()).hasSizeGreaterThan(3));
			}
		}
	}

	/** A draft is in no answer, and neither is that there is one. */
	@Test
	void aDraftIsNotSpokenOf() throws Exception {
		List<String> before = everythingSaidOf(TERMS);
		db.sql("insert into page_draft (page_id, based_on, content, saved_at, saved_by_name) select page_id, id,"
				+ " '{\"title\":{\"sr\":\"Nacrt\",\"en\":\"Draft\"},\"sections\":[]}'::jsonb, now(), 'Jelena' from page_version").update();

		assertThat(everythingSaidOf(TERMS)).isEqualTo(before);
	}

	private List<String> everythingSaidOf(String slug) throws Exception {
		List<String> said = new ArrayList<>();

		for (String address : List.of("/api/page-history/" + slug, "/api/page-versions/" + slug + "/1", "/api/page-versions/" + slug + "/1?lang=en")) {
			said.add(asked(address).getContentAsString());
		}

		return said;
	}

	/** The president's word has two versions here, and its addresses answer in the bytes of a page there is not. */
	@Test
	void thePresidentsWordIsAnsweredAsAPageThatIsNot() throws Exception {
		published("rec-predsednika", 2, "2027-03-01T10:00:00Z", "2027-03-05");

		for (String address : List.of("/api/page-history/%s", "/api/page-versions/%s/1", "/api/page-versions/%s/2", "/api/page-versions/%s/2?lang=en")) {
			MockHttpServletResponse his = asked(address.formatted("rec-predsednika"));
			MockHttpServletResponse none = asked(address.formatted("nema-te-strane"));

			assertThat(his.getStatus()).isEqualTo(404);
			assertThat(none.getStatus()).isEqualTo(404);
			assertThat(his.getContentAsString()).isEqualTo(none.getContentAsString());
			assertThat(his.getHeaderNames()).isEqualTo(none.getHeaderNames());
		}
	}

	@Test
	void whatIsNoVersionIsNotFoundAndWhatIsNoLanguageIsRefused() throws Exception {
		for (String number : List.of("0", "2", "01", "-1", "prva", "99999999999")) {
			assertThat(asked("/api/page-versions/" + TERMS + "/" + number).getStatus()).as(number).isEqualTo(404);
		}

		MockHttpServletResponse refused = asked("/api/page-versions/" + TERMS + "/1?lang=EN");
		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(refused.getContentAsString()).isEmpty();
	}

	/** Which one is in force changes at midnight and by a publication, so nobody between keeps an answer. */
	@Test
	void noAnswerIsKeptOnTheWay() throws Exception {
		for (String address : List.of("/api/page-history/" + TERMS, "/api/page-versions/" + TERMS + "/1", "/api/page-days")) {
			assertThat(asked(address).getHeader("Cache-Control")).as(address).contains("no-store");
		}
	}

	/** A page that is added later is neither among them nor the president's word, and somebody has to say which it is. */
	@Test
	void everyPageIsOneThatHasAHistoryOrThePresidentsWord() {
		assertThat(db.sql("select slug from static_page where slug <> 'rec-predsednika'").query(String.class).list())
				.containsExactlyInAnyOrderElementsOf(PageHistoryApi.PAGES_WITH_A_HISTORY);
	}
}
