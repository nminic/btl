package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.page.PageDraftChecks;
import com.btl.portal.domain.page.PageText;
import jakarta.servlet.http.HttpServletResponse;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
import org.flywaydb.core.api.migration.JavaMigration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnectionAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE COMMAND OF {@link PagesOnOrder}, over the context it runs in and nothing of the rest of the portal: that this one
 * starts at all is what says the command does. What the routes refuse is held by their own tests; here it is that they are
 * the ones asked, for whom, and that nothing is published which was not reviewed as it stands.
 *
 * <p>The box a case changes is never the first, there are two confirmed accounts beside the owner's, and the name of
 * neither is his.
 */
@SpringBootTest(classes = PagesOnOrder.class, webEnvironment = SpringBootTest.WebEnvironment.NONE,
		properties = "btl.superadmin.email=" + PagesOnOrderTest.THE_OWNER)
@ImportAutoConfiguration(ServiceConnectionAutoConfiguration.class)
@Import({ TestcontainersConfiguration.class, PageWriteApiTest.TheClockTheseCasesUse.class, PagesOnOrderTest.AnEmptyDatabase.class })
@Transactional
class PagesOnOrderTest {

	static final String THE_OWNER = "vlasnik-po-nalogu@primer.rs";

	private static final String ANOTHER = "drugi-po-nalogu@primer.rs";

	private static final String TERMS = "uslovi-koriscenja";

	private static final String RULEBOOK = "pravilnik";

	private static final String TODAY = "2027-05-04";

	/** What is said beside a version where nothing is. */
	private static final String PLAIN = "{\"material\": false}";

	private static final String OWNER_SIGNS = "Petar Vlasnik, preko koordinatora";

	/** Letters with marks, two spaces, quotation marks of both kinds, a table's bar and a space at the end of a line. */
	private static final String HIS_WORDS = "Član  šalje „žalbu” \"odmah\", đak | ćuti. \n\n- prva\n- druga";

	/** The command never migrates, and a database that has just been made has to be. */
	@TestConfiguration(proxyBeanMethods = false)
	static class AnEmptyDatabase {

		@Bean
		@Primary
		FlywayMigrationStrategy migrates() {
			return flyway -> flyway.migrate();
		}
	}

	@Autowired
	private PagesOnOrder onOrder;

	@Autowired
	private PageWriteApi pages;

	@Autowired
	private PageDrafts drafts;

	@Autowired
	private PageVersions versions;

	@Autowired
	private MemberOfAccount memberOfAccount;

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	private OneDraftAtATime drafting;

	@Autowired
	private PagesInBoxes inBoxes;

	@Autowired
	private PageTranslationApi translations;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper json;

	@Autowired
	private PageWriteApiTest.AClockTheCaseMoves clock;

	@Autowired
	private PostgreSQLContainer postgres;

	@Autowired
	private Flyway flyway;

	@Autowired
	private List<JavaMigration> migrations;

	@BeforeEach
	void theDayAndThePeople() {
		clock.moveTo(Instant.parse("2027-05-04T10:00:00Z"));
		account(ANOTHER, "Marko", "Drugi");
		account(THE_OWNER, "Petar", "Vlasnik");
		account("treci-po-nalogu@primer.rs", "Ana", "Treća");
	}

	private void account(String email, String first, String last) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values (?, ?, ?,"
				+ " (select id from role where code = 'competitor'), timestamptz '2026-09-02 10:00:00+00')")
				.params(first, last, email).update();
	}

	private static InputStream bytes(String text) {
		return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
	}

	private JsonNode answer(int status, String sent, String... command) throws IOException {
		PagesOnOrder.Answer answer = onOrder.answerTo(command, bytes(sent));
		String body = json.writeValueAsString(answer.body());
		assertThat(answer.status()).as("%s answered %s", List.of(command), body).isEqualTo(status);

		return json.readTree(body);
	}

	private String refused(int status, String sent, String... command) throws IOException {
		return answer(status, sent, command).path("reason").asString();
	}

	private static ObjectNode box(JsonNode form, int at) {
		return (ObjectNode) form.path("boxes").get(at);
	}

	/** The page as it stands with other words in its third box, kept as a draft. */
	private JsonNode savedWith(String page, String serbian, String english, String read) throws IOException {
		JsonNode form = answer(200, "", "open", page, "take-over");
		((ObjectNode) box(form, 2).path("sr")).put("body", serbian);
		((ObjectNode) box(form, 2).path("en")).put("body", english);
		box(form, 2).put("englishRead", read);

		return answer(200, form.toString(), "save", page);
	}

	private JsonNode review(String page, String revision, String day, String beside) throws IOException {
		return answer(200, beside, "review", page, revision, day);
	}

	private String codeOf(String page, String revision, String day, String beside) throws IOException {
		return review(page, revision, day, beside).path("code").asString();
	}

	/** A draft of this page, saved, reviewed and published today. */
	private String published(String page, String serbian, String day) throws IOException {
		String revision = savedWith(page, serbian, "In English: " + serbian, "said").path("revision").asString();
		String code = codeOf(page, revision, day, PLAIN);
		answer(200, PLAIN, "publish", page, revision, day, code);

		return code;
	}

	private static List<String> texts(JsonNode array) {
		return StreamSupport.stream(array.spliterator(), false).map(JsonNode::asString).toList();
	}

	private long drafts() {
		return db.sql("select count(*) from page_draft").query(Long.class).single();
	}

	private int lastVersion(String page) {
		return db.sql("select max(v.number) from page_version v join static_page p on p.id = v.page_id where p.slug = ?")
				.param(page).query(Integer.class).single();
	}

	@Test
	void whatIsOpenedAndSavedAsItIsChangesNothingAndLeavesNoEnglishToRead() throws IOException {
		JsonNode kept = answer(200, answer(200, "", "open", RULEBOOK).toString(), "save", RULEBOOK);

		assertThat(kept.path("differences")).isEmpty();
		assertThat(kept.path("englishToReview")).isEmpty();
		assertThat(kept.path("revision").asLong()).isPositive();
		assertThat(kept.path("code").isNull()).as("only a review has one").isTrue();
		assertThat(kept.path("validFrom").isNull()).isTrue();
	}

	@Test
	void theWordsOfTheOwnerAreReviewedBesideWhatStoodAndPublishedAsHeWroteThem() throws IOException {
		JsonNode before = answer(200, "", "open", TERMS);
		String key = box(before, 2).path("key").asString();
		JsonNode kept = savedWith(TERMS, HIS_WORDS, "In English.", "said");
		String revision = kept.path("revision").asString();

		String beside = "{\"note\": \"Odluka 7/2027.\", \"material\": true}";
		JsonNode review = review(TERMS, revision, "2027-06-01", beside);
		assertThat(review.path("note").asString()).isEqualTo("Odluka 7/2027.");
		assertThat(review.path("material").asBoolean()).isTrue();
		assertThat(review.path("differences")).hasSize(1);
		JsonNode change = review.path("differences").get(0);
		assertThat(change.path("section").asString()).isEqualTo(key);
		assertThat(change.path("what").asString()).isEqualTo("changed");
		assertThat(change.path("heading").asString()).isEqualTo(box(before, 2).path("sr").path("heading").asString());
		assertThat(texts(change.path("languages"))).containsExactly("sr", "en");
		assertThat(change.path("was").path("sr").path("body")).isEqualTo(box(before, 2).path("sr").path("body"));
		assertThat(change.path("is").path("sr").path("body").asString()).isEqualTo(HIS_WORDS);
		assertThat(change.path("is").path("en").path("body").asString()).isEqualTo("In English.");
		assertThat(review.path("validFrom").asString()).isEqualTo("2027-06-01");
		assertThat(review.path("titleWas")).isEqualTo(review.path("title")).isEqualTo(before.path("title"));

		int last = lastVersion(TERMS);
		JsonNode published = answer(200, beside, "publish", TERMS, revision,
				"2027-06-01", review.path("code").asString());

		assertThat(published.path("number").asInt()).isEqualTo(last + 1);
		assertThat(drafts()).isZero();
		assertThat(db.sql("select v.published_by_name || '/' || a.email || '/' || v.valid_from || '/' || v.note || '/' || v.material"
						+ " from page_version v join static_page p on p.id = v.page_id join account a on a.id = v.published_by"
						+ " where p.slug = ? and v.number = ?").params(TERMS, last + 1).query(String.class).single())
				.isEqualTo("Petar Vlasnik, preko koordinatora/" + THE_OWNER + "/2027-06-01/Odluka 7/2027./true");
		assertThat(db.sql("select s.body from page_version_section s join page_version v on v.id = s.version_id"
						+ " join static_page p on p.id = v.page_id where p.slug = ? and v.number = ? and s.key = ?")
				.params(TERMS, last + 1, key).query(String.class).single()).isEqualTo(HIS_WORDS);
	}

	@Test
	void anotherTitleIsShownBesideTheOneThatStood() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		String was = form.path("title").path("sr").asString();
		((ObjectNode) form.path("title")).put("sr", "Drugi naslov");
		JsonNode kept = answer(200, form.toString(), "save", TERMS);

		assertThat(kept.path("titleWas").path("sr").asString()).isEqualTo(was);
		assertThat(kept.path("title").path("sr").asString()).isEqualTo("Drugi naslov");
	}

	@Test
	void theDraftSaysWhoEnteredItAndOnWhoseOrder() throws IOException {
		assertThat(savedWith(TERMS, "Srpski.", "English.", "no").path("savedBy").asString())
				.isEqualTo("Petar Vlasnik, preko koordinatora");
		assertThat(db.sql("select a.email from page_draft d join account a on a.id = d.saved_by").query(String.class).single())
				.isEqualTo(THE_OWNER);
	}

	@Test
	void anEnglishTextNobodyReadIsNamedAndStopsThePublication() throws IOException {
		String key = box(answer(200, "", "open", TERMS), 2).path("key").asString();
		JsonNode kept = savedWith(TERMS, "Srpski.", "English.", "no");
		String revision = kept.path("revision").asString();
		assertThat(texts(kept.path("englishToReview"))).containsExactly(key);

		String code = codeOf(TERMS, revision, TODAY, PLAIN);
		assertThat(refused(400, "{\"material\": false}", "publish", TERMS, revision, TODAY, code))
				.isEqualTo(PageWriteApi.THE_DRAFT_CANNOT_BE_PUBLISHED);
		assertThat(drafts()).isOne();
	}

	@Test
	void onlyWhatWasReviewedAsItStandsIsPublished() throws IOException {
		String first = savedWith(TERMS, "Prvi.", "The first.", "said").path("revision").asString();
		String codeOfTheFirst = codeOf(TERMS, first, TODAY, PLAIN);
		String second = savedWith(TERMS, "Drugi.", "The second.", "said").path("revision").asString();
		String codeOfAnotherDay = codeOf(TERMS, second, "2027-05-05", PLAIN);
		String now = PLAIN;
		int last = lastVersion(TERMS);

		assertThat(refused(409, now, "publish", TERMS, first, TODAY, codeOfTheFirst)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
		assertThat(refused(409, now, "publish", TERMS, second, TODAY, codeOfTheFirst)).isEqualTo(PagesOnOrder.IT_WAS_NOT_REVIEWED);
		assertThat(refused(409, now, "publish", TERMS, second, TODAY, codeOfAnotherDay)).isEqualTo(PagesOnOrder.IT_WAS_NOT_REVIEWED);
		assertThat(lastVersion(TERMS)).isEqualTo(last);

		String code = codeOf(TERMS, second, TODAY, PLAIN);
		assertThat(code).matches("[0-9a-f]{12}-[0-9a-f]{12}").isEqualTo(codeOf(TERMS, second, TODAY, PLAIN));
		answer(200, now, "publish", TERMS, second, TODAY, code);
		assertThat(lastVersion(TERMS)).isEqualTo(last + 1);
	}

	/** What a draft changes is of the version it was written from, and a newer one is not what its writer had before him. */
	@Test
	void aDraftOfAnOlderVersionIsShownBesideThatVersion() throws IOException {
		JsonNode older = answer(200, "", "open", TERMS);
		String revision = savedWith(TERMS, "Novije.", "Newer.", "said").path("revision").asString();
		answer(200, PLAIN, "publish", TERMS, revision, TODAY, codeOf(TERMS, revision, TODAY, PLAIN));

		JsonNode before = box(older, 2).path("sr").path("body");
		((ObjectNode) box(older, 2).path("sr")).put("body", "Starije.");
		((ObjectNode) older).put("revision", 0);
		JsonNode kept = answer(200, older.toString(), "save", TERMS);

		assertThat(kept.path("differences").get(0).path("was").path("sr").path("body").asString()).isEqualTo(before.asString());
		assertThat(kept.path("latest").asInt()).isEqualTo(kept.path("basedOn").asInt() + 1);
	}

	@Test
	void aPageWithoutADraftHasNothingToReview() throws IOException {
		assertThat(refused(409, PLAIN, "review", TERMS, "0", TODAY)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
	}

	@Test
	void theRulebookInItsSeasonStillAsksForAReasonAndTheReviewSaysSoBefore() throws IOException {
		String revision = savedWith(RULEBOOK, "Srpski.", "English.", "said").path("revision").asString();
		String blank = "{\"note\": \" \", \"material\": false}";
		JsonNode review = review(RULEBOOK, revision, TODAY, blank);

		assertThat(review.path("warnings").toString()).contains("theRulebookChangesDuringItsSeason");
		assertThat(review(RULEBOOK, revision, "2028-01-01", blank).path("warnings").toString())
				.as("looked at for the day it is asked about").doesNotContain("theRulebookChangesDuringItsSeason");
		assertThat(refused(400, blank, "publish", RULEBOOK, revision, TODAY, review.path("code").asString()))
				.isEqualTo(PageWriteApi.THE_RULEBOOK_NEEDS_A_REASON);
		String reason = "{\"note\": \"Ispravka greške.\", \"material\": false}";
		answer(200, reason, "publish", RULEBOOK, revision, TODAY, codeOf(RULEBOOK, revision, TODAY, reason));
		assertThat(answer(200, "", "versions", RULEBOOK).get(0).path("note").asString()).isEqualTo("Ispravka greške.");
	}

	/** Whether the change is material is said, and a word that is not known is not passed over. */
	@ParameterizedTest
	@ValueSource(strings = { "", "null", "{}", "{\"note\": \"Razlog.\"}", "{\"beleska\": \"Razlog.\", \"material\": false}", "Razlog." })
	void whatIsSaidBesideAVersionIsReadStrictly(String beside) throws IOException {
		String revision = savedWith(TERMS, "Srpski.", "English.", "said").path("revision").asString();
		String code = codeOf(TERMS, revision, TODAY, PLAIN);

		assertThat(refused(400, beside, "review", TERMS, revision, TODAY)).isEqualTo(PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(refused(400, beside, "publish", TERMS, revision, TODAY, code)).isEqualTo(PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(drafts()).isOne();
	}

	@Test
	void aMisspelledFieldOfADraftIsRefusedAndNotReadAsAnEmptyText() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		ObjectNode words = (ObjectNode) box(form, 2).path("sr");
		words.set("bodi", words.remove("body"));

		assertThat(refused(400, form.toString(), "save", TERMS)).isEqualTo(PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(drafts()).isZero();
	}

	@Test
	void aDraftThatSomebodyElseSavedIsNotWrittenOver() throws IOException {
		String form = answer(200, "", "open", TERMS).toString();
		savedWith(TERMS, "Tuđe.", "His.", "no");

		assertThat(refused(409, form, "save", TERMS)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
	}

	@Test
	void aBoxThatIsNewStandsBesideNothingAndOneThatIsDeletedHasNothingAfterIt() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		String gone = box(form, 2).path("key").asString();
		box(form, 2).put("key", "nov-boks").put("englishRead", "said");
		String revision = answer(200, form.toString(), "save", TERMS).path("revision").asString();
		JsonNode differences = review(TERMS, revision, TODAY, PLAIN).path("differences");

		assertThat(differences).hasSize(2);
		assertThat(differences.get(0).path("section").asString()).isEqualTo("nov-boks");
		assertThat(differences.get(0).path("was").isNull()).isTrue();
		assertThat(differences.get(0).path("is").path("key").asString()).isEqualTo("nov-boks");
		assertThat(differences.get(1).path("was").path("key").asString()).isEqualTo(gone);
		assertThat(differences.get(1).path("is").isNull()).isTrue();
	}

	/** Without a translator it answers what the screen is told, and that is what says the route was asked with these words. */
	@Test
	void theEnglishOfOneBoxIsAskedOfTheTranslatorForTheDraftThatIsNamed() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		((ObjectNode) box(form, 2).path("sr")).put("body", "Srpski.");
		JsonNode kept = answer(200, form.toString(), "save", TERMS);
		String revision = kept.path("revision").asString();
		String key = kept.path("englishToReview").get(0).asString();

		assertThat(refused(503, "", "translate", TERMS, revision, key)).isEqualTo(PageTranslationApi.THE_TRANSLATOR_DID_NOT_ANSWER);
		assertThat(refused(400, "", "translate", TERMS, revision, "nema")).isEqualTo(PageTranslationApi.THERE_IS_NOTHING_TO_TRANSLATE);
		assertThat(refused(409, "", "translate", TERMS, "1" + revision, key)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
	}

	@Test
	void aScheduledVersionIsWithdrawnAnEarlierOneRestoredAndADraftThrownAway() throws IOException {
		int last = lastVersion(TERMS);
		String revision = savedWith(TERMS, "Srpski.", "English.", "said").path("revision").asString();
		answer(200, PLAIN, "publish", TERMS, revision, "2027-06-01", codeOf(TERMS, revision, "2027-06-01", PLAIN));

		answer(204, "", "withdraw", TERMS, Integer.toString(last + 1));
		assertThat(answer(200, "", "versions", TERMS).get(0).path("withdrawnBy").asString()).isEqualTo("Petar Vlasnik, preko koordinatora");
		assertThat(box(answer(200, "", "version", TERMS, Integer.toString(last + 1)), 2).path("sr").path("body").asString()).isEqualTo("Srpski.");

		JsonNode restored = answer(200, "", "restore", TERMS, "0", Integer.toString(last + 1));
		assertThat(restored.path("differences").get(0).path("is").path("sr").path("body").asString()).isEqualTo("Srpski.");
		assertThat(answer(200, "", "standing").toString()).contains("\"savedBy\":\"Petar Vlasnik, preko koordinatora\"");

		answer(204, "", "throw-away", TERMS, restored.path("revision").asString());
		assertThat(drafts()).isZero();
	}

	@ParameterizedTest
	@ValueSource(strings = { "open nema", "versions nema", "version nema 1", "version uslovi-koriscenja 999", "throw-away uslovi-koriscenja 1",
			"withdraw uslovi-koriscenja 999", "restore uslovi-koriscenja 0 999", "review nema 1 2027-05-04" })
	void whatIsNotThereIsSaidToBeSo(String command) throws IOException {
		assertThat(refused(404, PLAIN, command.split(" "))).isEqualTo(PagesOnOrder.THERE_IS_NO_SUCH_THING);
	}

	@ParameterizedTest
	@ValueSource(strings = { "objavi", "open", "open pravilnik 1", "open pravilnik take-over 1", "version pravilnik prva", "review pravilnik 1 1.1.2027", "standing 1" })
	void aCommandThatIsNotOneIsRefused(String command) throws IOException {
		assertThat(refused(400, "", command.split(" "))).isEqualTo(PagesOnOrder.THE_COMMAND_IS_NOT_KNOWN);
	}

	@Test
	void nothingAtAllIsNotACommand() throws IOException {
		assertThat(refused(400, "")).isEqualTo(PagesOnOrder.THE_COMMAND_IS_NOT_KNOWN);
	}

	/** Whose order it is has to be known: nobody named, an address nobody confirmed, or two of them, and nothing is written. */
	@ParameterizedTest
	@CsvSource({ "'',0", "nepotvrdjen-po-nalogu@primer.rs,0", THE_OWNER + ";" + ANOTHER + ",2" })
	void withoutExactlyOneOwnerNothingIsWritten(String named, int owners) throws IOException {
		account("nepotvrdjen-po-nalogu@primer.rs", "Petar", "Vlasnik");
		db.sql("update account set email_confirmed_at = null where email = 'nepotvrdjen-po-nalogu@primer.rs'").update();
		String form = answer(200, "", "open", TERMS).toString();
		PagesOnOrder elsewhere = new PagesOnOrder(pages, translations, drafts, db, named.split(";"), json);
		long standing = savedWith(RULEBOOK, "Srpski.", "English.", "said").path("revision").asLong();

		for (String[] command : new String[][] { { "save", TERMS }, { "throw-away", RULEBOOK, Long.toString(standing) } }) {
			PagesOnOrder.Answer refused = elsewhere.answerTo(command, bytes(form));

			assertThat(refused.status()).isEqualTo(409);
			assertThat(refused.body()).isEqualTo(new PagesOnOrder.No(PagesOnOrder.THE_OWNER_IS_NOT_NAMED_ONCE));
			assertThat(refused.said()).contains("names " + owners + " superadmins");
		}

		assertThat(drafts()).isOne();
		assertThat(db.sql("select revision from page_draft").query(Long.class).single()).isEqualTo(standing);
	}

	/** A draft is named, with whose it is and since when, and is taken over only where that is said. */
	@Test
	void aDraftThatStandsIsNotTakenOverUnsaidAndWhoseItWasStaysBesideIt() throws IOException {
		JsonNode mine = savedWith(TERMS, "Sa ekrana.", "From the screen.", "said");
		db.sql("update page_draft set saved_by_name = 'Marko Drugi'").update();

		JsonNode named = answer(409, "", "open", TERMS);
		assertThat(named.path("reason").asString()).isEqualTo(PagesOnOrder.THERE_IS_A_DRAFT);
		assertThat(named.path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(named.path("savedAt").asString()).isEqualTo("2027-05-04T10:00:00Z");
		assertThat(named.path("revision")).isEqualTo(mine.path("revision"));
		assertThat(named.has("boxes")).isFalse();
		assertThat(refused(400, "", "open", TERMS, "uzmi")).isEqualTo(PagesOnOrder.THE_COMMAND_IS_NOT_KNOWN);

		PagesOnOrder.Answer taken = onOrder.answerTo(new String[] { "open", TERMS, "take-over" }, bytes(""));
		assertThat(taken.status()).isEqualTo(200);
		assertThat(taken.said()).contains("Marko Drugi", "2027-05-04T10:00:00Z", mine.path("revision").asString());

		clock.moveTo(Instant.parse("2027-05-04T11:00:00Z"));
		JsonNode form = json.readTree(json.writeValueAsString(taken.body()));
		JsonNode kept = answer(200, form.toString(), "save", TERMS, "take-over");
		assertThat(kept.path("savedBy").asString()).isEqualTo(OWNER_SIGNS);
		assertThat(kept.path("found").path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(kept.path("found").path("savedAt").asString()).isEqualTo("2027-05-04T10:00:00Z");

		JsonNode review = review(TERMS, kept.path("revision").asString(), TODAY, PLAIN);
		assertThat(review.path("found")).isEqualTo(kept.path("found"));
		assertThat(review.path("savedAt").asString()).isEqualTo("2027-05-04T11:00:00Z");

		JsonNode again = savedWith(TERMS, "Još jednom.", "Once more.", "said");
		assertThat(again.path("found")).as("his own draft written over does not stand for the one he found")
				.isEqualTo(kept.path("found"));

		answer(204, "", "throw-away", TERMS, again.path("revision").asString());
		assertThat(savedWith(TERMS, "Novo.", "New.", "said").path("found").isNull()).isTrue();
	}

	/** Another writer's draft, entered on the screen: the name on it is what says so. */
	private String heSavedOnTheScreen(String page, String words, String name) throws IOException {
		String revision = savedWith(page, words, "In English: " + words, "said").path("revision").asString();
		db.sql("update page_draft set saved_by_name = ? where revision = ?").params(name, Long.parseLong(revision)).update();

		return revision;
	}

	private String wordsOfTheDraft(String page) throws IOException {
		return box(answer(200, "", "open", page, "take-over"), 2).path("sr").path("body").asString();
	}

	@ParameterizedTest
	@ValueSource(strings = { "save", "restore", "throw-away" })
	void anothersDraftIsNamedAndNeitherWrittenOverNorDeletedUntilThatIsSaid(String command) throws IOException {
		String form = answer(200, "", "open", TERMS).toString();
		String his = heSavedOnTheScreen(TERMS, "Markovo.", "Marko Drugi");
		/* The right revision and a wrong one are both told whose it is. */
		for (String revision : new String[] { his, "0" }) {
			String[] bare = switch (command) {
				case "save" -> new String[] { "save", TERMS };
				case "restore" -> new String[] { "restore", TERMS, revision, "1" };
				default -> new String[] { "throw-away", TERMS, revision };
			};

			JsonNode named = answer(409, form.replace("\"revision\":0", "\"revision\":" + revision), bare);

			assertThat(named.path("reason").asString()).isEqualTo(PagesOnOrder.THERE_IS_A_DRAFT);
			assertThat(named.path("savedBy").asString()).isEqualTo("Marko Drugi");
			assertThat(named.path("savedAt").asString()).isEqualTo("2027-05-04T10:00:00Z");
			assertThat(named.path("revision").asString()).isEqualTo(his);

			List<String> wrongWord = new ArrayList<>(List.of(bare));
			wrongWord.add("uzmi");
			assertThat(refused(400, form, wrongWord.toArray(String[]::new))).isEqualTo(PagesOnOrder.THE_COMMAND_IS_NOT_KNOWN);
		}

		assertThat(wordsOfTheDraft(TERMS)).isEqualTo("Markovo.");

		/* Told to take over a revision that does not stand, it still does not. */
		String[] late = switch (command) {
			case "save" -> new String[] { "save", TERMS, "take-over" };
			case "restore" -> new String[] { "restore", TERMS, "0", "1", "take-over" };
			default -> new String[] { "throw-away", TERMS, "0", "take-over" };
		};
		PagesOnOrder.Answer moved = onOrder.answerTo(late, bytes(form));
		assertThat(moved.status()).isEqualTo(409);
		assertThat(moved.body()).isInstanceOfSatisfying(PageWriteApi.Refused.class,
				one -> assertThat(one.reason()).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON));
		assertThat(moved.said()).as("nothing was taken over").isNull();

		String[] taking = switch (command) {
			case "save" -> new String[] { "save", TERMS, "take-over" };
			case "restore" -> new String[] { "restore", TERMS, his, "1", "take-over" };
			default -> new String[] { "throw-away", TERMS, his, "take-over" };
		};
		PagesOnOrder.Answer taken = onOrder.answerTo(taking,
				bytes(form.replace("\"revision\":0", "\"revision\":" + his)));

		assertThat(taken.status()).isEqualTo(command.equals("throw-away") ? 204 : 200);
		assertThat(taken.said()).contains("Marko Drugi", "2027-05-04T10:00:00Z", his);

		if (command.equals("throw-away")) {
			assertThat(drafts()).isZero();
		}
		else {
			assertThat(json.readTree(json.writeValueAsString(taken.body())).path("found").path("savedBy").asString())
					.isEqualTo("Marko Drugi");
		}
	}

	/** Restoring over his own draft keeps whose draft he had found, and asks no word for it. */
	@Test
	void aRestoreOverTheCoordinatorsDraftKeepsWhatWasFound() throws IOException {
		String his = heSavedOnTheScreen(TERMS, "Markovo.", "Marko Drugi");
		String mine = answer(200, "", "restore", TERMS, his, "1", "take-over").path("revision").asString();

		PagesOnOrder.Answer again = onOrder.answerTo(new String[] { "restore", TERMS, mine, "1" }, bytes(""));

		assertThat(again.status()).isEqualTo(200);
		assertThat(again.said()).isNull();
		assertThat(json.readTree(json.writeValueAsString(again.body())).path("found").path("savedBy").asString())
				.isEqualTo("Marko Drugi");
	}

	/** Two pages with a draft each: what is asked and kept is of the page the command names and of no other. */
	@Test
	void whoseDraftStandsAndWhatWasFoundAreOfThatPageAlone() throws IOException {
		String form = answer(200, "", "open", TERMS).toString();
		String hers = heSavedOnTheScreen(RULEBOOK, "Anino.", "Ana Treća");
		String mine = savedWith(TERMS, "Moje.", "Mine.", "said").path("revision").asString();

		answer(204, "", "throw-away", TERMS, mine);
		String his = heSavedOnTheScreen(TERMS, "Markovo.", "Marko Drugi");
		JsonNode kept = answer(200, form.replace("\"revision\":0", "\"revision\":" + his), "save", TERMS, "take-over");

		assertThat(kept.path("found").path("savedBy").asString()).isEqualTo("Marko Drugi");
		assertThat(drafts.foundBeside(Long.parseLong(hers))).as("nothing was found on the rulebook").isEmpty();
	}

	/** The owner is the one the installation names, not whoever has the role. */
	@Test
	void anAccountWithTheRoleOfASuperadminIsNotTheOwner() throws IOException {
		account("cetvrti-po-nalogu@primer.rs", "Uloga", "Super");
		assertThat(db.sql("update account set role_id = (select id from role where code = 'superadmin')"
				+ " where email = 'cetvrti-po-nalogu@primer.rs'").update()).isOne();

		assertThat(savedWith(TERMS, "Srpski.", "English.", "no").path("savedBy").asString()).isEqualTo(OWNER_SIGNS);
	}

	/** Umetnut jedan član: what the portal numbers otherwise by itself is as much a change as the box that was added. */
	@Test
	void theReviewShowsTheNumbersAndTheReferencesThatMoveWithANewArticle() throws IOException {
		JsonNode form = answer(200, "", "open", RULEBOOK);
		ArrayNode boxes = (ArrayNode) form.path("boxes");
		int at = 0;

		while (!"article".equals(boxes.get(at).path("level").asString())) {
			at++;
		}

		ObjectNode added = (ObjectNode) boxes.get(at).deepCopy();
		added.put("key", "umetnut-clan").put("englishRead", "said");
		((ObjectNode) added.path("sr")).put("body", "Umetnut tekst.");
		((ObjectNode) added.path("en")).put("body", "An inserted text.");
		String next = boxes.get(at + 1).path("key").asString();
		boxes.insert(at + 1, added);
		long after = StreamSupport.stream(boxes.spliterator(), false).skip(at + 2)
				.filter(one -> "article".equals(one.path("level").asString())).count();
		String revision = answer(200, form.toString(), "save", RULEBOOK).path("revision").asString();

		JsonNode renumbered = review(RULEBOOK, revision, TODAY, PLAIN).path("renumbered");

		assertThat(renumbered.path("boxes")).hasSize((int) after).allSatisfy(
				one -> assertThat(one.path("is").asInt()).isEqualTo(one.path("was").asInt() + 1));
		assertThat(renumbered.path("boxes").get(0).path("key").asString()).isEqualTo(next);
		assertThat(renumbered.path("references")).isNotEmpty().allSatisfy(
				one -> assertThat(one.path("is").asInt()).isEqualTo(one.path("was").asInt() + 1));
	}

	@Test
	void theNoteAndTheMarkAreShownAndAnotherOfEitherWasNotReviewed() throws IOException {
		String revision = savedWith(TERMS, "Srpski.", "English.", "said").path("revision").asString();
		String beside = "{\"note\": \"Prva.\", \"material\": false}";
		String code = codeOf(TERMS, revision, TODAY, beside);

		for (String other : new String[] { "{\"note\": \"Druga.\", \"material\": false}", "{\"note\": \"Prva.\", \"material\": true}",
				PLAIN }) {
			assertThat(refused(409, other, "publish", TERMS, revision, TODAY, code)).isEqualTo(PagesOnOrder.IT_WAS_NOT_REVIEWED);
		}

		assertThat(drafts()).isOne();
		answer(200, beside, "publish", TERMS, revision, TODAY, code);
	}

	@Test
	void aPublicationThatIsRepeatedIsToldWhichNumberItAlreadyIs() throws IOException {
		int last = lastVersion(TERMS);
		String revision = savedWith(TERMS, "Prva objava.", "First.", "said").path("revision").asString();
		String code = codeOf(TERMS, revision, TODAY, PLAIN);
		answer(200, PLAIN, "publish", TERMS, revision, TODAY, code);

		JsonNode again = answer(409, PLAIN, "publish", TERMS, revision, TODAY, code);
		assertThat(again.path("reason").asString()).isEqualTo(PagesOnOrder.IT_IS_ALREADY_PUBLISHED);
		assertThat(again.path("number").asInt()).isEqualTo(last + 1);
		assertThat(again.path("publishedBy").asString()).isEqualTo(OWNER_SIGNS);
		assertThat(again.path("standing").asString()).isEqualTo("inForce");
		assertThat(again.path("validFrom").asString()).isEqualTo(TODAY);
		assertThat(lastVersion(TERMS)).isEqualTo(last + 1);

		/* Another note, another day or a code nobody was given names no version. */
		assertThat(refused(409, "{\"note\": \"Druga.\", \"material\": false}", "publish", TERMS, revision, TODAY, "x"))
				.isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
		assertThat(refused(409, PLAIN, "publish", TERMS, revision, TODAY, "bez-crte")).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);

		published(TERMS, "Druga objava.", "2027-06-01");
		assertThat(answer(409, PLAIN, "publish", TERMS, revision, TODAY, code).path("number").asInt()).isEqualTo(last + 1);
		answer(204, "", "withdraw", TERMS, Integer.toString(last + 2));
		String draft = savedWith(TERMS, "Treća.", "Third.", "said").path("revision").asString();
		String third = codeOf(TERMS, draft, "2027-06-02", PLAIN);
		answer(200, PLAIN, "publish", TERMS, draft, "2027-06-02", third);
		answer(204, "", "withdraw", TERMS, Integer.toString(last + 3));
		assertThat(refused(409, PLAIN, "publish", TERMS, draft, "2027-06-02", third))
				.as("a withdrawn version is not published").isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);

		published(TERMS, "Od danas druga.", TODAY);
		assertThat(answer(409, PLAIN, "publish", TERMS, revision, TODAY, code).path("standing").asString())
				.as("another one has been published since").isEqualTo("past");
	}

	/** The same words may be published more than once; the note, the mark and the day say which of the times it was. */
	@Test
	void theRepeatNamesThePublicationThatWasReviewedAndNotAnotherOfTheSameWords() throws IOException {
		int last = lastVersion(TERMS);
		String revision = savedWith(TERMS, "Ista.", "In English: Ista.", "said").path("revision").asString();
		String first = codeOf(TERMS, revision, TODAY, PLAIN);
		answer(200, PLAIN, "publish", TERMS, revision, TODAY, first);
		int versions = 1;

		for (String[] again : new String[][] { { "{\"note\": \"Vraćeno.\", \"material\": false}", TODAY },
				{ "{\"material\": true}", TODAY }, { PLAIN, "2027-06-01" } }) {
			published(TERMS, "Druga " + versions + ".", again[1].equals(TODAY) ? TODAY : "2027-05-04");
			String draft = savedWith(TERMS, "Ista.", "In English: Ista.", "said").path("revision").asString();
			answer(200, again[0], "publish", TERMS, draft, again[1], codeOf(TERMS, draft, again[1], again[0]));
			versions += 2;

			assertThat(answer(409, PLAIN, "publish", TERMS, revision, TODAY, first).path("number").asInt()).isEqualTo(last + 1);
		}

		assertThat(lastVersion(TERMS)).isEqualTo(last + versions);
	}

	/** The same command run twice at once: the second one reviews the draft and finds it gone when its turn comes. */
	@Test
	void aPublicationThatFindsItselfDoneWhileItWaitedSaysTheSame() throws IOException {
		int last = lastVersion(TERMS);
		String revision = savedWith(TERMS, "Uporedo.", "At once.", "said").path("revision").asString();
		String code = codeOf(TERMS, revision, TODAY, PLAIN);
		PageWriteApi twice = new PageWriteApi(db, versions, drafts, memberOfAccount, clock, transaction, drafting, inBoxes) {

			@Override
			ResponseEntity<?> publish(WhoIsAsking.Member asking, String slug, String as, WhatWasSent<ToPublish> sent,
					HttpServletResponse response) throws IOException {
				super.publish(asking, slug, as, sent, response);

				return super.publish(asking, slug, as, sent, response);
			}
		};
		PagesOnOrder overtaken = new PagesOnOrder(twice, translations, drafts, db, new String[] { THE_OWNER }, json);

		PagesOnOrder.Answer answer = overtaken.answerTo(new String[] { "publish", TERMS, revision, TODAY, code }, bytes(PLAIN));

		assertThat(answer.body()).isInstanceOfSatisfying(PagesOnOrder.AlreadyPublished.class,
				one -> assertThat(one.number()).isEqualTo(last + 1));
		assertThat(lastVersion(TERMS)).isEqualTo(last + 1);
	}

	@Test
	void theReviewSaysWhatStopsThePublication() throws IOException {
		JsonNode kept = savedWith(TERMS, "", "", "said");

		JsonNode review = review(TERMS, kept.path("revision").asString(), TODAY, PLAIN);

		assertThat(review.path("refusals").toString()).contains(PageDraftChecks.THE_SECTION_IS_EMPTY);
		assertThat(review.path("refusalsInAll").asInt()).isPositive();
	}

	@Test
	void theLineOfTheLastChangeThatGoesAwayIsShown() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		JsonNode kept = answer(200, form.toString(), "save", TERMS);

		assertThat(kept.path("datesTakenOut").toString()).contains("Poslednja izmena: ");
		assertThat(review(TERMS, kept.path("revision").asString(), TODAY, PLAIN).path("datesTakenOut"))
				.isEqualTo(kept.path("datesTakenOut"));
	}

	@Test
	void anEnglishThatAMachineWroteStaysMarkedAsItsWhenTheDraftIsOpened() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		((ObjectNode) box(form, 2).path("en")).put("body", "By a machine.");
		box(form, 2).put("englishOrigin", PageText.BY_A_MACHINE);
		answer(200, form.toString(), "save", TERMS);

		assertThat(box(answer(200, "", "open", TERMS, "take-over"), 2).path("englishOrigin").asString())
				.isEqualTo(PageText.BY_A_MACHINE);
	}

	/** The two rules of every body of the portal hold for what the command reads too. */
	@Test
	void aZeroCharacterAndANumberWithAPointAreRefused() throws IOException {
		JsonNode form = answer(200, "", "open", TERMS);
		((ObjectNode) box(form, 2).path("sr")).put("body", "Nula\u0000.");
		assertThat(refused(400, form.toString(), "save", TERMS)).isEqualTo(PageWriteApi.THE_FORM_IS_NOT_COMPLETE);

		((ObjectNode) box(form, 2).path("sr")).put("body", "Bez nule.");
		((ObjectNode) form).put("revision", 0.5);
		assertThat(refused(400, form.toString(), "save", TERMS)).isEqualTo(PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(drafts()).isZero();
	}

	/** As it is run: a process that is given its settings from outside and prints an answer and nothing else, though it has
	 *  something to warn of: half of what the translator is switched on with. */
	private byte[] printed(String database, String... command) throws IOException {
		Map<String, String> settings = Map.of("spring.datasource.url", postgres.getJdbcUrl().replaceFirst("/[^/?]+(\\?|$)", "/" + database + "$1"),
				"spring.datasource.username", postgres.getUsername(), "spring.datasource.password", postgres.getPassword(), "btl.translator.key", "x");
		PrintStream out = System.out;
		ByteArrayOutputStream printed = new ByteArrayOutputStream();

		try {
			settings.forEach(System::setProperty);
			System.setOut(new PrintStream(printed, true, StandardCharsets.US_ASCII));
			PagesOnOrder.main(command);
		}
		finally {
			System.setOut(out);
			settings.keySet().forEach(System::clearProperty);
			answered = printed.toByteArray();
		}

		return answered;
	}

	private byte[] answered;

	@Test
	void theAnswerAndNothingElseIsPrintedInUtf8AndARefusalEndsInAnError() throws IOException {
		JsonNode pages = json.readTree(printed(postgres.getDatabaseName(), "standing"));
		assertThat(pages).hasSize(4);
		assertThat(pages.toString()).contains("Uslovi korišćenja");

		assertThatThrownBy(() -> printed(postgres.getDatabaseName(), "open", "nema")).isInstanceOf(IllegalStateException.class);
		assertThat(json.readTree(answered).path("reason").asString()).isEqualTo(PagesOnOrder.THERE_IS_NO_SUCH_THING);
	}

	/** Whatever stands in the way of a command, standard output carries a reason and nothing else. */
	@Test
	void whatStandsInTheWayIsPrintedAsAReason() throws IOException {
		assertThatThrownBy(() -> printed("there_is_none", "standing"));
		assertThat(reasonPrinted()).isEqualTo(PagesOnOrder.THE_DATABASE_DOES_NOT_ANSWER);

		PrintStream errors = System.err;
		ByteArrayOutputStream said = new ByteArrayOutputStream();

		try {
			System.setErr(new PrintStream(said, true, StandardCharsets.UTF_8));
			/* The accounts of these cases are not committed, so the process sees no superadmin. */
			assertThatThrownBy(() -> printed(postgres.getDatabaseName(), "throw-away", TERMS, "1"))
					.isInstanceOf(IllegalStateException.class);
		}
		finally {
			System.setErr(errors);
		}

		assertThat(reasonPrinted()).isEqualTo(PagesOnOrder.THE_OWNER_IS_NOT_NAMED_ONCE);
		assertThat(said.toString(StandardCharsets.UTF_8)).contains("names 0 superadmins");
	}

	private String reasonPrinted() {
		return json.readTree(answered).path("reason").asString();
	}

	@Test
	void aFailureIsNamedByWhatStandsUnderIt() {
		assertThat(PagesOnOrder.reasonOf(new IllegalStateException(new SQLException("gone", "08006"))))
				.isEqualTo(PagesOnOrder.THE_DATABASE_DOES_NOT_ANSWER);
		assertThat(List.of(new SQLException("taken", "23505"), new SQLException("unsaid"), new IllegalStateException("other")))
				.allSatisfy(one -> assertThat(PagesOnOrder.reasonOf(one)).isEqualTo(PagesOnOrder.THE_COMMAND_FAILED));
	}

	/** One that is behind is not migrated either: that is what a deploy does, and this is not one. */
	@Test
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	void aSchemaThatIsBehindOrAheadOfThisCodeStopsTheCommand() throws IOException {
		/* Nothing is rolled back here, so whatever fails, what this case and the ones before it wrote is taken away. */
		try {
			db.sql("create database behind").update();
			assertThatThrownBy(() -> printed("behind", "standing")).hasRootCauseInstanceOf(FlywayValidateException.class);
			assertThat(reasonPrinted()).isEqualTo(PagesOnOrder.THE_SCHEMA_IS_NOT_OF_THIS_IMAGE);

			String history = flyway.getConfiguration().getTable();
			db.sql("insert into " + history + " (installed_rank, version, description, type, script, checksum, installed_by,"
					+ " execution_time, success) values (9999, '9999', 'later', 'SQL', 'V9999__later.sql', 1, 'x', 1, true)").update();

			assertThatThrownBy(() -> printed(postgres.getDatabaseName(), "standing")).hasRootCauseInstanceOf(FlywayValidateException.class);
		}
		finally {
			db.sql("delete from " + flyway.getConfiguration().getTable() + " where version = '9999'").update();
			db.sql("delete from account where email like '%-po-nalogu@primer.rs'").update();
		}
	}

	/**
	 * Found on a stack that the portal had migrated and not here: the schema of these cases is made by this context, so a
	 * migration in Java it does not know is missing on both sides.
	 */
	@Test
	void theCommandKnowsEveryMigrationThatIsWrittenInJava() throws IOException {
		try (Stream<Path> sources = Files.walk(Path.of("src/main/java"))) {
			assertThat(migrations).extracting(one -> one.getClass().getSimpleName() + ".java").isNotEmpty()
					.containsExactlyInAnyOrderElementsOf(sources.map(file -> file.getFileName().toString())
							.filter(name -> name.matches("V[0-9]+__.*\\.java")).toList());
		}
	}

	@Test
	void thePortalItselfNeverFindsTheCommand() {
		assertThat(AnnotatedElementUtils.hasAnnotation(PagesOnOrder.class, Component.class)).isFalse();
	}

	/** The script and the class meet in one name, and what the script starts has neither a port nor a name others dial. */
	@Test
	void theScriptStartsThisClass() throws IOException {
		String script = Files.readString(Path.of("../deploy/pages.sh"));

		assertThat(script).contains("-Dloader.main=" + PagesOnOrder.class.getName() + " ", "run --rm -T --no-deps --entrypoint java backend");
		assertThat(script).doesNotContain("--service-ports", "--use-aliases", "--publish");
	}

	private record Ran(int code, String printed) {
	}

	/** The script as it is run on the server, with a docker in front of it that only says what it was asked. */
	private static Ran script(String docker, String... words) throws Exception {
		return script(Map.of(), docker, words);
	}

	private static Ran script(Map<String, String> settings, String docker, String... words) throws Exception {
		Path beside = Files.createTempDirectory("pages-sh");
		Path fake = Files.writeString(beside.resolve("docker"), "#!/bin/sh\n" + docker + "\n");
		assertThat(fake.toFile().setExecutable(true)).isTrue();
		List<String> command = new ArrayList<>(List.of("sh", "../deploy/pages.sh"));
		command.addAll(List.of(words));
		ProcessBuilder starting = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
		starting.environment().merge(starting.environment().keySet().stream().filter("path"::equalsIgnoreCase).findFirst()
				.orElse("PATH"), beside.toString(), (path, first) -> first + File.pathSeparator + path);
		starting.environment().putAll(settings);
		Process running = starting.start();
		String printed = new String(running.getInputStream().readAllBytes(), StandardCharsets.UTF_8).strip();

		return new Ran(running.waitFor(), printed);
	}

	@Test
	void theScriptTakesTheStackItIsToldAndNoOther() throws Exception {
		for (String stack : new String[] { "prod", "qa" }) {
			Ran ran = script("echo \"$@\"", stack, "standing");

			assertThat(ran.code()).isZero();
			assertThat(ran.printed()).startsWith("compose -f compose." + stack + ".yml run ").endsWith(" standing")
					.containsOnlyOnce("compose." );
		}
	}

	/** The answer may hold a text nobody published, so a lost connection or a kill leaves nothing of it behind. */
	@ParameterizedTest
	@CsvSource({ "HUP,129", "TERM,143" })
	void theScriptThatIsStoppedLeavesNoAnswerBehind(String signal, int code) throws Exception {
		Path held = Files.createTempDirectory("pages-sh-held");

		Ran ran = script(Map.of("TMPDIR", held.toString().replace('\\', '/')),
				"echo tajni nacrt; [ -n \"$(ls \"$TMPDIR\")\" ] || exit 9; kill -" + signal + " $PPID", "prod", "standing");

		assertThat(ran.code()).isEqualTo(code);
		try (Stream<Path> left = Files.list(held)) {
			assertThat(left).isEmpty();
		}
	}

	@Test
	void theScriptAnswersWithAReasonAlsoWhereThePortalNeverRan() throws Exception {
		assertThat(script("echo \"$@\"", "proba", "standing"))
				.isEqualTo(new Ran(2, "{\"reason\": \"theFirstWordIsNotAStack\"}"));
		assertThat(script("echo 'no password' >&2; exit 15", "qa", "standing"))
				.isEqualTo(new Ran(15, "{\"reason\": \"theCommandDidNotRun\"}"));
		assertThat(script("echo '{\"reason\": \"nothingIsDifferent\"}'; exit 1", "qa", "standing"))
				.isEqualTo(new Ran(1, "{\"reason\": \"nothingIsDifferent\"}"));
	}
}
