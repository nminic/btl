package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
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
		JsonNode form = answer(200, "", "open", page);
		((ObjectNode) box(form, 2).path("sr")).put("body", serbian);
		((ObjectNode) box(form, 2).path("en")).put("body", english);
		box(form, 2).put("englishRead", read);

		return answer(200, form.toString(), "save", page);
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

		JsonNode review = answer(200, "", "review", TERMS, revision, "2027-06-01");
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
		JsonNode published = answer(200, "{\"note\": \"Odluka 7/2027.\", \"material\": true}", "publish", TERMS, revision,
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
		JsonNode kept = savedWith(TERMS, "Srpski.", "English.", "no");
		String revision = kept.path("revision").asString();
		assertThat(texts(kept.path("englishToReview"))).containsExactly(box(answer(200, "", "open", TERMS), 2).path("key").asString());

		String code = answer(200, "", "review", TERMS, revision, TODAY).path("code").asString();
		assertThat(refused(400, "{\"material\": false}", "publish", TERMS, revision, TODAY, code))
				.isEqualTo(PageWriteApi.THE_DRAFT_CANNOT_BE_PUBLISHED);
		assertThat(drafts()).isOne();
	}

	@Test
	void onlyWhatWasReviewedAsItStandsIsPublished() throws IOException {
		String first = savedWith(TERMS, "Prvi.", "The first.", "said").path("revision").asString();
		String codeOfTheFirst = answer(200, "", "review", TERMS, first, TODAY).path("code").asString();
		String second = savedWith(TERMS, "Drugi.", "The second.", "said").path("revision").asString();
		String codeOfAnotherDay = answer(200, "", "review", TERMS, second, "2027-05-05").path("code").asString();
		String now = "{\"material\": false}";
		int last = lastVersion(TERMS);

		assertThat(refused(409, now, "publish", TERMS, first, TODAY, codeOfTheFirst)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
		assertThat(refused(409, now, "publish", TERMS, second, TODAY, codeOfTheFirst)).isEqualTo(PagesOnOrder.IT_WAS_NOT_REVIEWED);
		assertThat(refused(409, now, "publish", TERMS, second, TODAY, codeOfAnotherDay)).isEqualTo(PagesOnOrder.IT_WAS_NOT_REVIEWED);
		assertThat(lastVersion(TERMS)).isEqualTo(last);

		String code = answer(200, "", "review", TERMS, second, TODAY).path("code").asString();
		assertThat(code).matches("[0-9a-f]{12}").isEqualTo(answer(200, "", "review", TERMS, second, TODAY).path("code").asString());
		answer(200, now, "publish", TERMS, second, TODAY, code);
		assertThat(lastVersion(TERMS)).isEqualTo(last + 1);
	}

	/** What a draft changes is of the version it was written from, and a newer one is not what its writer had before him. */
	@Test
	void aDraftOfAnOlderVersionIsShownBesideThatVersion() throws IOException {
		JsonNode older = answer(200, "", "open", TERMS);
		String revision = savedWith(TERMS, "Novije.", "Newer.", "said").path("revision").asString();
		String code = answer(200, "", "review", TERMS, revision, TODAY).path("code").asString();
		answer(200, "{\"material\": false}", "publish", TERMS, revision, TODAY, code);

		JsonNode before = box(older, 2).path("sr").path("body");
		((ObjectNode) box(older, 2).path("sr")).put("body", "Starije.");
		JsonNode kept = answer(200, older.toString(), "save", TERMS);

		assertThat(kept.path("differences").get(0).path("was").path("sr").path("body").asString()).isEqualTo(before.asString());
		assertThat(kept.path("latest").asInt()).isEqualTo(kept.path("basedOn").asInt() + 1);
	}

	@Test
	void aPageWithoutADraftHasNothingToReview() throws IOException {
		assertThat(refused(409, "", "review", TERMS, "0", TODAY)).isEqualTo(PageWriteApi.THE_DRAFT_HAS_MOVED_ON);
	}

	@Test
	void theRulebookInItsSeasonStillAsksForAReasonAndTheReviewSaysSoBefore() throws IOException {
		String revision = savedWith(RULEBOOK, "Srpski.", "English.", "said").path("revision").asString();
		JsonNode review = answer(200, "", "review", RULEBOOK, revision, TODAY);
		String code = review.path("code").asString();

		assertThat(review.path("warnings").toString()).contains("theRulebookChangesDuringItsSeason");
		assertThat(answer(200, "", "review", RULEBOOK, revision, "2028-01-01").path("warnings").toString())
				.as("looked at for the day it is asked about").doesNotContain("theRulebookChangesDuringItsSeason");
		assertThat(refused(400, "{\"note\": \" \", \"material\": false}", "publish", RULEBOOK, revision, TODAY, code))
				.isEqualTo(PageWriteApi.THE_RULEBOOK_NEEDS_A_REASON);
		answer(200, "{\"note\": \"Ispravka greške.\", \"material\": false}", "publish", RULEBOOK, revision, TODAY, code);
		assertThat(answer(200, "", "versions", RULEBOOK).get(0).path("note").asString()).isEqualTo("Ispravka greške.");
	}

	/** Whether the change is material is said, and a word that is not known is not passed over. */
	@ParameterizedTest
	@ValueSource(strings = { "", "null", "{}", "{\"note\": \"Razlog.\"}", "{\"beleska\": \"Razlog.\", \"material\": false}", "Razlog." })
	void whatIsSaidBesideAVersionIsReadStrictly(String beside) throws IOException {
		String revision = savedWith(TERMS, "Srpski.", "English.", "said").path("revision").asString();
		String code = answer(200, "", "review", TERMS, revision, TODAY).path("code").asString();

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
		JsonNode differences = answer(200, "", "review", TERMS, revision, TODAY).path("differences");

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
		String code = answer(200, "", "review", TERMS, revision, "2027-06-01").path("code").asString();
		answer(200, "{\"material\": false}", "publish", TERMS, revision, "2027-06-01", code);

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
		assertThat(refused(404, "", command.split(" "))).isEqualTo(PagesOnOrder.THERE_IS_NO_SUCH_THING);
	}

	@ParameterizedTest
	@ValueSource(strings = { "objavi", "open", "open pravilnik 1", "version pravilnik prva", "review pravilnik 1 1.1.2027", "standing 1" })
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
		PagesOnOrder elsewhere = new PagesOnOrder(pages, translations, db, named.split(";"), json);

		assertThatThrownBy(() -> elsewhere.answerTo(new String[] { "save", TERMS }, bytes(form)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("names " + owners + " superadmins");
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

	/** One that is behind is not migrated either: that is what a deploy does, and this is not one. */
	@Test
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	void aSchemaThatIsBehindOrAheadOfThisCodeStopsTheCommand() throws IOException {
		db.sql("create database behind").update();
		assertThatThrownBy(() -> printed("behind", "standing")).hasRootCauseInstanceOf(FlywayValidateException.class);

		String history = flyway.getConfiguration().getTable();
		db.sql("insert into " + history + " (installed_rank, version, description, type, script, checksum, installed_by,"
				+ " execution_time, success) values (9999, '9999', 'later', 'SQL', 'V9999__later.sql', 1, 'x', 1, true)").update();

		try {
			assertThatThrownBy(() -> printed(postgres.getDatabaseName(), "standing")).hasRootCauseInstanceOf(FlywayValidateException.class);
		}
		finally {
			db.sql("delete from " + history + " where version = '9999'").update();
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
}
