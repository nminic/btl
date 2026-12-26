package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.page.EnglishOfASection;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.Says;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.node.StringNode;

import java.io.IOException;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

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

	/** Raised out of reach for every other test, and measured here as the portal ships it. */
	private static final String PROPOSALS_AN_HOUR = "btl.attempts.page-proposals-per-hour";

	/** Shorter than the portal's, so that a case about a slow service is not twenty seconds long. */
	private static final long THE_TERM = 2000;

	private static final ATranslatorOfItsOwn SERVICE = started();

	private static ATranslatorOfItsOwn started() {
		try {
			return new ATranslatorOfItsOwn();
		} catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
	}

	@DynamicPropertySource
	static void aTranslatorThatIsOn(DynamicPropertyRegistry settings) throws IOException {
		Properties shipped = new Properties();

		try (Reader reading = Files.newBufferedReader(Path.of("src", "main", "resources", "application.properties"))) {
			shipped.load(reading);
		}

		settings.add(PROPOSALS_AN_HOUR, () -> shipped.getProperty(PROPOSALS_AN_HOUR));
		settings.add("btl.translator.key", () -> ATranslatorOfItsOwn.KEY);
		settings.add("btl.translator.region", () -> ATranslatorOfItsOwn.REGION);
		settings.add("btl.translator.address", SERVICE::address);
		settings.add("btl.translator.wait-millis", () -> THE_TERM);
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

	@Autowired
	private PageVersions versions;

	private final Map<String, String> cookies = new HashMap<>();

	private long revision;

	@BeforeEach
	void aDraftOfTwoSections() throws Exception {
		SERVICE.asked.clear();
		SERVICE.status = 200;
		SERVICE.waitMillis = 0;
		SERVICE.endless = false;
		SERVICE.inFront = "";
		SERVICE.answeredWithHalf.clear();
		SERVICE.changing = text -> text;
		account(OVER_THE_SPONSORS, "entity:sponsors");
		account(AN_EDITOR, "entity:pages");
		revision = saved("Naslov druge", "Pišite na info@primer.rs ili vidite [kalendar](/kalendar).");
	}

	@AfterEach
	void nothingOfItStays() {
		db.sql("delete from page_draft").update();
		db.sql("delete from page_translation_request").update();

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

		return kept(Map.of("revision", standing, "basedOn", 1,
				"title", Map.of("sr", "Uslovi", "en", "Terms"), "sections", List.of(
						Map.of("key", "prva", "sr", Map.of("heading", "Naslov prve", "body", "Tekst prve"),
								"en", Map.of("heading", "The first", "body", "Words of the first")),
						Map.of("key", "druga", "sr", Map.of("heading", heading, "body", body))))).path("revision").asLong();
	}

	/** Saved as it is given; where it does not say that the writer read it, he did not. */
	private JsonNode kept(Object draft) throws Exception {
		ObjectNode sent = mapper.valueToTree(draft);
		sent.path("sections").forEach(section -> ((ObjectNode) section).putIfAbsent("englishRead", StringNode.valueOf("no")));
		MockHttpServletResponse kept = send(HttpMethod.PUT, TERMS + "/draft", sent, AN_EDITOR);

		assertThat(kept.getStatus()).as(kept.getContentAsString()).isEqualTo(200);

		return mapper.readTree(kept.getContentAsString());
	}

	/** The page as it is in force, with one line put behind the last of its third section in Serbian. */
	private ObjectNode aLineAddedToTheTerms(String line) throws Exception {
		db.sql("delete from page_draft").update();
		JsonNode begun = mapper.readTree(send(HttpMethod.GET, TERMS + "/draft", "", AN_EDITOR).getContentAsString());
		ObjectNode draft = mapper.createObjectNode();

		List.of("revision", "basedOn", "title", "sections").forEach(name -> draft.set(name, begun.path(name)));
		ObjectNode serbian = (ObjectNode) draft.path("sections").get(2).path("sr");
		serbian.put("body", serbian.path("body").asString() + "\n" + line);

		return draft;
	}

	private Map<String, Object> of(String section) {
		return Map.of("revision", revision, "section", section);
	}

	/** Asked box by box it is one article and no more, its reference as a key, and one that comes back without it is none. */
	@Test
	void ofABoxOnlyTheBoxIsSentAndItsReferenceHasToComeBack() throws Exception {
		String address = "pravilnik/draft?as=boxes";
		JsonNode begun = mapper.readTree(send(HttpMethod.GET, address, "", AN_EDITOR).getContentAsString());
		ObjectNode draft = mapper.createObjectNode();
		List.of("revision", "basedOn", "title", "boxes").forEach(name -> draft.set(name, begun.path(name)));
		String english = null;

		for (JsonNode box : draft.path("boxes")) {
			((ObjectNode) box).put("englishRead", "no");

			if (box.path("key").asString().equals("clan-12")) {
				english = box.path("en").path("body").asString();
				((ObjectNode) box.path("sr")).put("body", box.path("sr").path("body").asString() + "\n\nVidi član [[#clan-58]].");
			}
		}

		JsonNode kept = mapper.readTree(send(HttpMethod.PUT, address, draft, AN_EDITOR).getContentAsString());
		Map<String, Object> asked = Map.of("revision", kept.path("revision").asLong(), "section", "clan-12");
		JsonNode proposed = mapper.readTree(send(HttpMethod.POST, "pravilnik/draft/translated?as=boxes", asked, AN_EDITOR).getContentAsString());

		assertThat(SERVICE.textsAsked()).containsExactly("Vidi član [[#clan-58]].");
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(english + "\n\nEN: Vidi član [[#clan-58]].");

		SERVICE.changing = text -> text.replace("[[#clan-58]]", "58");
		MockHttpServletResponse lost = send(HttpMethod.POST, "pravilnik/draft/translated?as=boxes", asked, AN_EDITOR);
		assertThat(lost.getStatus()).isNotEqualTo(200);
		assertThat(lost.getContentAsString()).contains("reason");

		/* A machine's words put over the English of the version and then thrown away: what the version said of the same
		   Serbian is put back, not the machine's, and only the new sentence is sent. */
		SERVICE.changing = text -> text;
		SERVICE.asked.clear();
		JsonNode without = kept;

		for (String words : List.of(english.replaceAll("(?m)^(?=.)", "M: "), "")) {
			ObjectNode next = mapper.createObjectNode();
			JsonNode last = without;
			List.of("revision", "basedOn", "title", "boxes").forEach(name -> next.set(name, last.path(name)));

			for (JsonNode box : next.path("boxes")) {
				((ObjectNode) box).put("englishRead", "no");

				if (box.path("key").asString().equals("clan-12")) {
					((ObjectNode) box.path("en")).put("body", words);
					((ObjectNode) box).put("englishOrigin", PageText.BY_A_MACHINE);
				}
			}

			without = mapper.readTree(send(HttpMethod.PUT, address, next, AN_EDITOR).getContentAsString());
			assertThat(without.path("revision").asLong()).isGreaterThan(last.path("revision").asLong());
		}

		asked = Map.of("revision", without.path("revision").asLong(), "section", "clan-12");
		proposed = mapper.readTree(send(HttpMethod.POST, "pravilnik/draft/translated?as=boxes", asked, AN_EDITOR).getContentAsString());
		assertThat(SERVICE.textsAsked()).containsExactly("Vidi član [[#clan-58]].");
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(english + "\n\nEN: Vidi član [[#clan-58]].");

		/* The screen of today asks about a whole section of the same draft, by its key, and there is no box to it. */
		SERVICE.changing = text -> text;
		SERVICE.asked.clear();
		assertThat(send(HttpMethod.POST, "pravilnik/draft/translated", asked, AN_EDITOR).getStatus()).isEqualTo(400);
		assertThat(SERVICE.asked).isEmpty();

		/* What is remembered of a version is read and the connection given back: with ten of them the portal would stop after
		   ten openings of a draft. A pass on a schedule may hold one for a moment, so it is asked until none is held. */
		Instant until = Instant.now().plusSeconds(5);

		while (pool.getHikariPoolMXBean().getActiveConnections() > 0 && Instant.now().isBefore(until)) {
			Thread.sleep(20);
		}

		assertThat(pool.getHikariPoolMXBean().getActiveConnections()).isZero();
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
		assertThat(proposed.path("headingProposed").asBoolean()).isTrue();
		assertThat(proposed.path("proposed")).isEqualTo(mapper.readTree("[1]"));
	}

	/**
	 * Of a section that is published already only the line that was added is sent, and its place among the lines of the
	 * English is named. Taken into the draft as it came, it stays a proposal until somebody says that he read it.
	 */
	@Test
	void ofASectionInForceOnlyWhatChangedIsProposedAndTakingItIsNotReadingIt() throws Exception {
		JsonNode draft = kept(aLineAddedToTheTerms("\nNova obaveza."));
		JsonNode section = draft.path("sections").get(2);
		String english = section.path("en").path("body").asString();
		revision = draft.path("revision").asLong();

		JsonNode proposed = answer(200, of(section.path("key").asString()));

		assertThat(SERVICE.textsAsked()).containsExactly("Nova obaveza.");
		assertThat(proposed.path("en").path("heading")).isEqualTo(section.path("en").path("heading"));
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(english + "\n\nEN: Nova obaveza.");
		assertThat(proposed.path("headingProposed").asBoolean()).isFalse();
		assertThat(proposed.path("proposed")).isEqualTo(mapper.readTree("[" + (english.split("\n", -1).length + 2) + "]"));

		ObjectNode taken = mapper.createObjectNode();
		List.of("revision", "basedOn", "title", "sections").forEach(name -> taken.set(name, draft.path(name)));
		((ObjectNode) taken.path("sections").get(2)).set("en", proposed.path("en"));
		((ObjectNode) taken.path("sections").get(2)).set("englishOrigin", proposed.path("englishOrigin"));
		JsonNode after = kept(taken);

		assertThat(after.path("sections").get(2).path("englishReviewed").asBoolean()).isFalse();
		assertThat(after.path("sections").get(2).path("englishOrigin").asString()).isEqualTo("machine");
		assertThat(after.path("refusals").toString()).contains("theEnglishWasNotReviewed");

		taken.set("revision", after.path("revision"));
		((ObjectNode) taken.path("sections").get(2)).put("englishRead", "said");
		assertThat(kept(taken).path("sections").get(2).path("englishReviewed").asBoolean()).isTrue();
	}

	/** The third section of a draft, one line after another as it stands in this language. */
	private static String[] linesOf(JsonNode draft, String language) {
		return draft.path("sections").get(2).path(language).path("body").asString().split("\n", -1);
	}

	private static void write(ObjectNode draft, String language, String... lines) {
		((ObjectNode) draft.path("sections").get(2).path(language)).put("body", String.join("\n", lines));
	}

	/** What the screen sends of a draft it was answered: with the proposal in it, where one was taken. */
	private ObjectNode form(JsonNode state, JsonNode proposal) {
		ObjectNode form = mapper.createObjectNode();
		List.of("revision", "basedOn", "title", "sections").forEach(name -> form.set(name, state.path(name).deepCopy()));

		if (proposal != null) {
			ObjectNode section = (ObjectNode) form.path("sections").get(2);
			section.set("en", proposal.path("en"));
			section.set("englishOrigin", proposal.path("englishOrigin"));
		}

		return form;
	}

	/** Saves it, and asks for the English of the third section as it then is. */
	private JsonNode proposedAfter(ObjectNode draft) throws Exception {
		SERVICE.asked.clear();
		revision = kept(draft).path("revision").asLong();

		return answer(200, of(draft.path("sections").get(2).path("key").asString()));
	}

	/**
	 * A line put right by hand stays put right when another is added (review of PR 982, V1): beside a proposal, after one
	 * was taken, and where nothing is sent at all.
	 */
	@Test
	void theEnglishPutRightByHandStaysWhenAParagraphIsAdded() throws Exception {
		ObjectNode draft = aLineAddedToTheTerms("\nNova obaveza.");
		String[] english = linesOf(draft, "en");
		String[] serbian = linesOf(draft, "sr");
		english[0] = "Put right by hand.";
		write(draft, "en", english);

		JsonNode proposed = proposedAfter(draft);
		assertThat(SERVICE.textsAsked()).containsExactly("Nova obaveza.");
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(String.join("\n", english) + "\n\nEN: Nova obaveza.");
		assertThat(proposed.path("changed")).isEqualTo(mapper.readTree("[{\"line\":" + (english.length + 2) + ",\"from\":\"translated\",\"was\":null}]"));

		JsonNode state = kept(form(draft, null).put("revision", revision));
		ObjectNode again = form(state, proposed);
		write(again, "en", (String.join("\n", english) + "\n\nA new duty, put right.").split("\n", -1));
		write(again, "sr", (String.join("\n", serbian) + "\n\nJoš jedna.").split("\n", -1));

		proposed = proposedAfter(again);
		assertThat(SERVICE.textsAsked()).containsExactly("Još jedna.");
		assertThat(proposed.path("en").path("body").asString())
				.isEqualTo(String.join("\n", english) + "\n\nA new duty, put right.\n\nEN: Još jedna.");

		ObjectNode shorter = form(kept(form(again, null).put("revision", revision)), null);
		write(shorter, "sr", serbian[0]);
		write(shorter, "en", english[0]);
		proposed = proposedAfter(shorter);
		assertThat(SERVICE.asked).isEmpty();
		assertThat(proposed.path("en").path("body").asString()).isEqualTo("Put right by hand.");
		assertThat(proposed.path("changed")).isEmpty();
		assertThat(proposed.path("englishOrigin").asString()).isEqualTo("person");
	}

	/** The Serbian of a line and of the heading as they are in force again: their English is what is in force, it is named
	 *  and it is not sent (review of PR 982, V2). */
	@Test
	void theSerbianPutBackHasTheEnglishOfTheVersionAgainAndItIsNamed() throws Exception {
		ObjectNode draft = aLineAddedToTheTerms("");
		String[] inForce = linesOf(draft, "en");
		String[] serbian = linesOf(draft, "sr");
		String first = serbian[0];
		JsonNode headings = draft.path("sections").get(2).path("sr").path("heading");
		serbian[0] = "Članarina se ne vraća.";
		write(draft, "sr", serbian);
		((ObjectNode) draft.path("sections").get(2).path("sr")).put("heading", "Drugi naslov");

		JsonNode proposed = proposedAfter(draft);
		assertThat(SERVICE.textsAsked()).containsExactly("Drugi naslov", "Članarina se ne vraća.");
		JsonNode state = kept(form(draft, proposed).put("revision", revision));
		assertThat(state.path("sections").get(2).path("en").path("body").asString()).startsWith("EN: Članarina");

		ObjectNode back = form(state, null);
		serbian[0] = first;
		write(back, "sr", serbian);
		((ObjectNode) back.path("sections").get(2).path("sr")).set("heading", headings);
		proposed = proposedAfter(back);

		assertThat(SERVICE.asked).isEmpty();
		assertThat(proposed.path("en").path("body").asString().split("\n", -1)[0]).isEqualTo(inForce[0]);
		assertThat(proposed.path("proposed")).isEmpty();
		assertThat(proposed.path("headingProposed").asBoolean()).isFalse();
		assertThat(proposed.path("changed")).isEqualTo(mapper.readTree("[{\"line\":1,\"from\":\"version\",\"was\":\"EN: Članarina se ne vraća.\"}]"));
		assertThat(proposed.path("headingChanged")).isEqualTo(mapper.readTree("{\"line\":1,\"from\":\"version\",\"was\":\"EN: Drugi naslov\"}"));
		assertThat(proposed.path("englishOrigin").asString()).isEqualTo("person");
	}

	/** Putting one line of a proposal right is not reading the others, and saying that one read them is. */
	@Test
	void theSectionStaysAMachinesUntilEveryLineOfItIsSomebodys() throws Exception {
		JsonNode proposed = proposedAfter(aLineAddedToTheTerms("\nNova obaveza.\n\nI još jedna."));
		ObjectNode taken = form(mapper.readTree(send(HttpMethod.GET, TERMS + "/draft", "", AN_EDITOR).getContentAsString()), proposed);
		String body = proposed.path("en").path("body").asString();
		assertThat(body).endsWith("EN: Nova obaveza.\n\nEN: I još jedna.");

		for (String[] put : List.of(new String[] {"EN: Nova obaveza.", "A new duty.", "machine"}, new String[] {"EN: I još jedna.", "And one more.", "person"})) {
			taken = form(kept(taken), null);
			body = body.replace(put[0], put[1]);
			write(taken, "en", body.split("\n", -1));
			((ObjectNode) taken.path("sections").get(2)).put("englishOrigin", "person");
			JsonNode section = kept(taken).path("sections").get(2);
			taken.set("revision", mapper.readTree(send(HttpMethod.GET, TERMS + "/draft", "", AN_EDITOR).getContentAsString()).path("revision"));

			assertThat(section.path("englishOrigin").asString()).as(put[1]).isEqualTo(put[2]);
			assertThat(section.path("englishReviewed").asBoolean()).as("nobody said that he read it").isFalse();
		}
	}

	/** Kept before anything was known of its English, a draft is read as one saved once from its version: the heading
	 *  whose Serbian he changed waits for its English. By the rule of that day the section was reviewed, since he changed a
	 *  line of it; not a word of it changes, nor whose it is, and it waits to be read. */
	@Test
	void aDraftKeptBeforeIsReadAsSavedOnceFromItsVersion() throws Exception {
		ObjectNode draft = aLineAddedToTheTerms("\nNova obaveza.");
		String[] english = linesOf(draft, "en");
		english[0] = "Put right by hand.";
		write(draft, "en", english);
		((ObjectNode) draft.path("sections").get(2).path("sr")).put("heading", "Drugi naslov");
		revision = kept(draft).path("revision").asLong();
		assertThat(db.sql("update page_draft set content = jsonb_set(jsonb_set(content - 'beside', '{sections,2,englishReviewed}', 'true'),"
				+ " '{sections,2,englishOrigin}', '\"machine\"') where jsonb_exists(content, 'beside')").update()).isEqualTo(1);

		JsonNode proposed = answer(200, of(draft.path("sections").get(2).path("key").asString()));

		assertThat(SERVICE.textsAsked()).containsExactly("Drugi naslov", "Nova obaveza.");
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(String.join("\n", english) + "\n\nEN: Nova obaveza.");
		String read = send(HttpMethod.GET, TERMS + "/draft", "", AN_EDITOR).getContentAsString();
		assertThat(read).doesNotContain("beside", "writtenFor");
		ObjectNode section = (ObjectNode) mapper.readTree(read).path("sections").get(2);
		assertThat(section.path("englishReviewed").asBoolean()).isFalse();
		assertThat(section.path("englishOrigin").asString()).isEqualTo("machine");
		assertThat(List.of(section.path("sr"), section.path("en"))).isEqualTo(List.of(draft.path("sections").get(2).path("sr"), draft.path("sections").get(2).path("en")));
	}

	/**
	 * The last section ends with the line of the last change in the version and not in the draft, and the English has a
	 * sentence more. Neither moves what stands beside what: the line the writer rewrote in English is his.
	 */
	@Test
	void theLastSectionIsLaidBesideTheVersionWithoutTheLineOfItsLastChange() throws Exception {
		ObjectNode draft = aLineAddedToTheTerms("x");
		ObjectNode last = (ObjectNode) draft.path("sections").get(draft.path("sections").size() - 1);
		String[] serbian = last.path("sr").path("body").asString().split("\n", -1);
		String[] english = last.path("en").path("body").asString().split("\n", -1);
		serbian[2] = "Drugi pasus je nov.";
		english[4] = "The writer said it otherwise.";
		((ObjectNode) last.path("sr")).put("body", String.join("\n", serbian));
		((ObjectNode) last.path("en")).put("body", String.join("\n", english));
		revision = kept(draft).path("revision").asLong();

		JsonNode proposed = answer(200, of(last.path("key").asString()));

		english[2] = "EN: Drugi pasus je nov.";
		assertThat(SERVICE.textsAsked()).containsExactly("Drugi pasus je nov.");
		assertThat(proposed.path("en").path("body").asString()).isEqualTo(String.join("\n", english))
				.contains("in the Serbian language");
	}

	/** Somebody published another version since: what changed is told from the one this draft was written from. In a
	 *  transaction, because a version that is written cannot be taken away again. */
	@Test
	@Transactional
	void whatChangedIsToldFromTheVersionTheDraftBeganFrom() throws Exception {
		JsonNode draft = kept(aLineAddedToTheTerms("Nova obaveza."));
		revision = draft.path("revision").asLong();
		db.sql("insert into page_version (page_id, number, title, published_at, published_by_name, valid_from)"
				+ " select page_id, 2, 'Drugi uslovi', '2026-12-01 10:00+00', 'Neko Drugi', '2026-12-01' from page_draft").update();

		answer(200, of(draft.path("sections").get(2).path("key").asString()));

		assertThat(SERVICE.textsAsked()).containsExactly("Nova obaveza.");
	}

	@Test
	void whereNothingChangedNothingIsSentAndTheEnglishThatStandsIsAnswered() throws Exception {
		ObjectNode draft = aLineAddedToTheTerms("Nova obaveza.");
		revision = kept(draft).path("revision").asLong();
		JsonNode other = draft.path("sections").get(1);

		JsonNode proposed = answer(200, of(other.path("key").asString()));

		assertThat(proposed.path("en")).isEqualTo(other.path("en"));
		assertThat(proposed.path("proposed")).isEmpty();
		assertThat(SERVICE.asked).isEmpty();
	}

	/**
	 * What keeps the English of a line that did not change is that the two languages of a page have the same lines. Asked
	 * of every section of every page there is, so that the proposal is of what changed and not of the whole page.
	 */
	@Test
	void theTwoLanguagesOfEveryPageInForceStandSideBySide() {
		List<PageText> pages = db.sql("select id from page_version").query(Long.class).list().stream()
				.map(versions::textOf).map(text -> text.undated().text()).toList();

		assertThat(pages).hasSize(4);
		assertThat(pages.stream().flatMap(page -> page.sections().stream()
				.filter(section -> !PageDraft.begun(page).englishOf(section.key(), page).texts().isEmpty())).map(PageText.Section::key))
				.isEmpty();
	}

	/** What a rulebook written anew would take of the two million free characters of a month, which the whole portal shares. */
	@Test
	void theWholeRulebookIsALittleOverOneInAHundredOfTheMonth() {
		PageText rulebook = versions.textOf(db.sql("select v.id from page_version v join static_page p on p.id = v.page_id"
				+ " where p.slug = 'pravilnik'").query(Long.class).single());
		PageText nothing = new PageText(rulebook.title(), List.of());
		PageDraft written = PageDraft.begun(nothing).saved(Says.said(new PageText(rulebook.title(), rulebook.sections().stream()
				.map(one -> new PageText.Section(one.key(), null, one.sr(), new PageText.Words("", ""), false, "person")).toList())), nothing);
		int characters = rulebook.sections().stream().flatMap(one -> written.englishOf(one.key(), nothing).texts().stream())
				.mapToInt(String::length).sum();

		assertThat(characters).isBetween(18_000, 22_000);
	}

	/** Counted while the service holds the request: a transaction of the route would be a connection in use. */
	@Test
	void nothingIsHeldWhileTheServiceIsWaitedOn() throws Exception {
		AtomicInteger inUse = new AtomicInteger(-1);
		SERVICE.whileAsked = () -> inUse.set(pool.getHikariPoolMXBean().getActiveConnections());

		answer(200, of("druga"));

		assertThat(inUse).hasValue(0);
	}

	/** Somebody saves the same draft while the service holds the request; a row held by the route would stop him. */
	@Test
	void theDraftCanBeSavedWhileTheServiceIsWaitedOn() throws Exception {
		AtomicLong meanwhile = new AtomicLong();
		SERVICE.whileAsked = () -> {
			try {
				db.sql("select 1 from page_draft d join static_page p on p.id = d.page_id for update nowait").query(Integer.class).single();
				meanwhile.set(saved("Naslov druge", "Izmenjeno u međuvremenu"));
			} catch (Exception failed) {
				throw new IllegalStateException(failed);
			}
		};

		assertThat(answer(200, of("druga")).path("en").path("body").asString()).startsWith("EN: Pišite");
		assertThat(meanwhile.get()).isGreaterThan(revision);
	}

	@Test
	void aServiceThatIsSlowerThanTheTermIsNotWaitedFor() throws Exception {
		SERVICE.waitMillis = 3 * THE_TERM;
		long from = System.nanoTime();

		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslatorDidNotAnswer");
		assertThat(Duration.ofNanos(System.nanoTime() - from)).isBetween(Duration.ofMillis(THE_TERM), Duration.ofMillis(3 * THE_TERM - 500));
	}

	@Test
	void theSpentQuotaOfTheMonthIsSaidByItsName(CapturedOutput log) throws Exception {
		int before = log.getAll().length();
		SERVICE.status = 403;
		String refusal = SERVICE.refusal;

		try {
			SERVICE.refusal = "{\"error\":{\"code\":403001,\"message\":\"Naslov druge: exceeded its free quota\"}}";
			assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslationQuotaIsSpent");
		} finally {
			SERVICE.refusal = refusal;
		}

		assertThat(log.getAll().substring(before)).contains("403001").doesNotContain("Naslov druge");
	}

	/** What stands in the words of a line comes back or nothing does; the table and the drawing are never sent at all. */
	@ParameterizedTest
	@CsvSource(delimiter = '#', value = {"**kalendar** # kalendar", "https://primer.rs/a # https://primer.rs/b", "[kalendar](/kalendar) # [kalendar] (/kalendar)",
			"[kalendar](/kalendar) # [kalendar](/calendar)", "Subota # Sat | Sun", "Subota # ''"})
	void aTranslationThatBrokeTheTextIsNotProposed(String was, String is) throws Exception {
		String body = "Vidi **kalendar**, https://primer.rs/a, ovde: [kalendar](/kalendar)\n\n| Dan | Sat |\n|---|---|\n| Subota | 9 |\n\n[[gallery]]";
		revision = saved("Naslov druge", body);

		assertThat(answer(200, of("druga")).path("en").path("body").asString()).isEqualTo("EN: Vidi **kalendar**, https://primer.rs/a, ovde:"
				+ " [kalendar](/kalendar)\n\n| EN: Dan | EN: Sat |\n|---|---|\n| EN: Subota | 9 |\n\n[[gallery]]");
		assertThat(SERVICE.textsAsked()).containsExactly("Naslov druge", "Vidi **kalendar**, https://primer.rs/a, ovde: [kalendar](/kalendar)", "Dan", "Sat", "Subota");

		SERVICE.changing = text -> is.isEmpty() && text.contains(was) ? "" : text.replace(was, is);
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslationCannotBeUsed");
	}

	@Test
	void moreLinesThanOneRequestMayCarryAreNotSent() throws Exception {
		revision = saved("", "a\n".repeat(EnglishOfASection.TEXTS_AT_MOST));
		assertThat(answer(200, of("druga")).path("proposed")).hasSize(EnglishOfASection.TEXTS_AT_MOST);
		SERVICE.asked.clear();

		revision = saved("", "a\n".repeat(EnglishOfASection.TEXTS_AT_MOST + 1));
		assertThat(answer(400, of("druga")).path("reason").asString()).isEqualTo("thereIsTooMuchToTranslate");
		assertThat(SERVICE.asked).isEmpty();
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
		revision = saved(" ", " \n ");
		assertThat(answer(400, of("druga")).path("reason").asString()).isEqualTo("thereIsNothingToTranslate");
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
		int before = log.getAll().length();
		SERVICE.status = 500;
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslatorDidNotAnswer");

		SERVICE.status = 200;
		SERVICE.answeredWithHalf.add("Naslov druge");
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslatorDidNotAnswer");
		SERVICE.answeredWithHalf.clear();

		SERVICE.changing = text -> text.replace("/kalendar)", "/calendar)");
		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslationCannotBeUsed");

		assertThat(log.getAll().substring(before)).isNotEmpty().doesNotContain("Naslov druge", "info@primer.rs");
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* What a proposal may take (security review of PR 982, S2 and S3)                                             */
	/* ---------------------------------------------------------------------------------------------------------- */

	private static final String WHO_AND_HOW_MUCH = "select a.email || ' ' || r.characters from page_translation_request r"
			+ " join account a on a.id = r.account_id where r.asked_at between now() - interval '1 minute' and now() order by r.id";

	private List<String> counted() {
		return db.sql(WHO_AND_HOW_MUCH).query(String.class).list();
	}

	/** Who asked and how many characters went, and it stood already while the service was being asked. */
	@Test
	void aProposalLeavesWhoAskedAndHowMuchWentAndItIsWrittenBeforeItGoes() throws Exception {
		List<String> during = new ArrayList<>();
		SERVICE.whileAsked = () -> during.addAll(counted());

		answer(200, of("druga"));

		int sent = SERVICE.textsAsked().stream().mapToInt(String::length).sum();
		assertThat(sent).isGreaterThan(20);
		assertThat(during).containsExactly(AN_EDITOR + " " + sent);
		assertThat(counted()).isEqualTo(during);
	}

	/** The share of the month is the whole portal's: here somebody who is no longer there has taken the rest of it. */
	@Test
	void aProposalOverTheShareOfTheMonthIsNotSentAndIsRefusedAsTheSpentQuota() throws Exception {
		answer(200, of("druga"));
		int sent = SERVICE.textsAsked().stream().mapToInt(String::length).sum();
		db.sql("insert into page_translation_request (asked_at, characters) values (now() - interval '29 days', ?)")
				.param(PageTranslationAllowance.AT_MOST - 2 * sent + 1).update();
		SERVICE.asked.clear();

		assertThat(answer(503, of("druga")).path("reason").asString()).isEqualTo("theTranslationQuotaIsSpent");
		assertThat(SERVICE.asked).isEmpty();
		assertThat(counted()).hasSize(1);

		db.sql("update page_translation_request set characters = characters - 1 where account_id is null").update();
		answer(200, of("druga"));
		assertThat(counted()).hasSize(2);
	}

	/** A refusal of the service gives the characters back; an answer that cannot be used, and one that never came, do not. */
	@Test
	void theCharactersAreGivenBackOnlyWhereTheServiceDidNotCountThem() throws Exception {
		for (int refusal : List.of(401, 403, 429, 500)) {
			SERVICE.status = refusal;
			answer(503, of("druga"));
			assertThat(counted()).as("refused with %d", refusal).isEmpty();
		}

		SERVICE.status = 200;
		SERVICE.changing = text -> "";
		answer(503, of("druga"));
		assertThat(counted()).hasSize(1);

		SERVICE.endless = true;
		answer(503, of("druga"));
		assertThat(counted()).hasSize(2);
	}

	/** A section with nothing changed asks for nothing, so it takes nothing, of the month or of the hour. */
	@Test
	void whatIsNotSentTakesNothing() throws Exception {
		revision = kept(aLineAddedToTheTerms("")).path("revision").asLong();
		String same = db.sql("select content -> 'sections' -> 0 ->> 'key' from page_draft").query(String.class).single();

		for (int one = 0; one <= 60; one++) {
			assertThat(answer(200, of(same)).path("proposed")).isEmpty();
		}

		assertThat(counted()).isEmpty();
		assertThat(SERVICE.asked).isEmpty();
	}

	@Test
	void oneAccountAsksSixtyTimesInAnHourAndAnotherIsNotStoppedByIt() throws Exception {
		for (int one = 0; one < 60; one++) {
			answer(200, of("druga"));
		}

		MockHttpServletResponse refused = send(HttpMethod.POST, TERMS + "/draft/translated", of("druga"), AN_EDITOR);
		assertThat(refused.getStatus()).isEqualTo(429);
		assertThat(mapper.readTree(refused.getContentAsString()).path("reason").asString()).isEqualTo("tooManyAttempts");
		assertThat(Integer.parseInt(refused.getHeader("Retry-After"))).isBetween(3000, 3600);
		assertThat(SERVICE.asked).hasSize(60);
		assertThat(counted()).hasSize(60);

		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?), 'entity:pages')")
				.param(OVER_THE_SPONSORS).update();
		assertThat(send(HttpMethod.POST, TERMS + "/draft/translated", of("druga"), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);
	}

	/** What stops the longest section is its length and nothing in it: this one took minutes before (S1). */
	@Test
	void aSectionOfTwentyThousandLettersIsAnsweredInAFewSeconds() throws Exception {
		revision = saved("Naslov druge", "a".repeat(PageWriteApi.A_SECTION_AT_MOST));
		long from = System.nanoTime();

		answer(200, of("druga"));
		assertThat(Duration.ofNanos(System.nanoTime() - from)).isLessThan(Duration.ofMillis(THE_TERM));
	}

	/** The longest section that can be saved goes in one request. */
	@Test
	void theLongestSectionFitsInOneRequest() {
		assertThat(PageWriteApi.A_HEADING_AT_MOST + PageWriteApi.A_SECTION_AT_MOST)
				.isLessThanOrEqualTo(Translator.AT_MOST_IN_ONE_REQUEST);
	}
}
