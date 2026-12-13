package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * WHAT V120 DOES TO THE PRESIDENT'S WORD THAT IS ALREADY THERE, against a real database.
 *
 * <p><b>Why this exists.</b> V120 only edits text, and every other case in this suite starts from a database V120 has just finished
 * editing, so by the time a case can look the text is the new text whether the migration did its work or was never there. What
 * these cases ask is what no other can: given the text that stood immediately BEFORE V120, does V120 give the text the portal serves,
 * change nothing outside its own list of edits, and REFUSE every text it was not written for, itself included? The refusal is the
 * point: the pages are not editable through any screen, but a database whose president's word is not the text V120 was written
 * against must stop the migration, not skip the edit and go on publishing the words the owner corrected.
 *
 * <p><b>How the text before V120 is made.</b> V120 names the old text of every edit, so the page is put back by the reverse of each
 * edit ({@link TheWrittenPagesBeforeV71#undoBodyEdits}), each new text standing exactly once to be taken out. It is proved by
 * behaviour, not by the shape of the undo: every case first asks whether the old words are really back in both languages.
 */
class TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String PRESIDENT = TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.PRESIDENT;

	private static final List<String> EVERY_SECTION_IT_NAMES = List.of(PRESIDENT + " #1 sr", PRESIDENT + " #1 en");

	private static int theNumberOfEditsV120Makes() {
		return 6;
	}

	/** Every heading and body of both tables, by page, place and language, so two readings compare row by row. */
	private Map<String, String> everyText() {
		Map<String, String> texts = new TreeMap<>();

		db.sql("select p.slug || ' #' || s.position || ' sr' as key, s.heading || E'\\n' || s.body from static_page_section s"
						+ " join static_page p on p.id = s.page_id")
				.query((row, number) -> Map.entry(row.getString(1), row.getString(2)))
				.list().forEach(each -> texts.put(each.getKey(), each.getValue()));
		db.sql("select p.slug || ' #' || s.position || ' ' || t.language, t.heading || E'\\n' || t.body"
						+ " from static_page_section_translation t join static_page_section s on s.id = t.section_id"
						+ " join static_page p on p.id = s.page_id")
				.query((row, number) -> Map.entry(row.getString(1), row.getString(2)))
				.list().forEach(each -> texts.put(each.getKey(), each.getValue()));

		assertThat(texts).as("there is no page text at all, so this case measures nothing").isNotEmpty();

		return texts;
	}

	private String bodyOf(String slug, int position, String language) {
		return language.equals("sr")
				? db.sql("select s.body from static_page_section s join static_page p on p.id = s.page_id"
								+ " where p.slug = :slug and s.position = :position")
						.param("slug", slug).param("position", position).query(String.class).single()
				: db.sql("select t.body from static_page_section_translation t"
								+ " join static_page_section s on s.id = t.section_id join static_page p on p.id = s.page_id"
								+ " where p.slug = :slug and s.position = :position and t.language = :language")
						.param("slug", slug).param("position", position).param("language", language)
						.query(String.class).single();
	}

	private void setBody(String slug, int position, String language, String body) {
		int changed = language.equals("sr")
				? db.sql("update static_page_section s set body = :body from static_page p"
								+ " where p.id = s.page_id and p.slug = :slug and s.position = :position")
						.param("body", body).param("slug", slug).param("position", position).update()
				: db.sql("update static_page_section_translation t set body = :body from static_page_section s, static_page p"
								+ " where s.id = t.section_id and p.id = s.page_id and p.slug = :slug"
								+ " and s.position = :position and t.language = :language")
						.param("body", body).param("slug", slug).param("position", position)
						.param("language", language).update();

		assertThat(changed).as("there is no %s text of %s #%s to write", language, slug, position).isOne();
	}

	private TheWrittenPagesBeforeV71.Edit edit(String label, String language) {
		return TheWrittenPagesBeforeV71.bodyEditsOf(migrationSql("120")).stream()
				.filter(each -> each.label().equals(label) && each.language().equals(language)).findFirst()
				.orElseThrow(() -> new AssertionError("V120 has no edit called " + label + " in " + language));
	}

	/** The page as it stood before V120, and the proof that this is so: the old words are back in both languages. */
	private void theTextAsItStoodBeforeV120() {
		TheWrittenPagesBeforeV71.undoBodyEdits(db, "120");

		assertThat(bodyOf(PRESIDENT, 1, "sr"))
				.as("the fixture did not put the Serbian words back, so V120 below has nothing to change and this case measures nothing")
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_RANKING_IN_SERBIAN)
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_COMMA_IN_SERBIAN)
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_MEMBERSHIP_IN_SERBIAN)
				.doesNotContain("visinske razlike");
		assertThat(bodyOf(PRESIDENT, 1, "en"))
				.as("the fixture did not put the English words back")
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_RANKING_IN_ENGLISH)
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_MEMBERSHIP_IN_ENGLISH)
				.contains(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_OLD_ADDRESS_IN_ENGLISH)
				.doesNotContain("elevation difference");
	}

	private void v120() {
		jdbc.execute(migrationSql("120"));
	}

	/** V120 run once more, and the error PostgreSQL answers with. The last thing a case may ask: the transaction aborts. */
	private PSQLException v120Refused() {
		Throwable stopped = catchThrowable(this::v120);

		assertThat(stopped)
				.as("V120 ran over text it was not written for and said nothing: a replace() that matches nothing passes silently")
				.isNotNull();

		Throwable cause = NestedExceptionUtils.getMostSpecificCause(stopped);

		assertThat(cause).as("V120 stopped with something other than an error from PostgreSQL")
				.isInstanceOf(PSQLException.class);

		return (PSQLException) cause;
	}

	/**
	 * V120 OVER THE TEXT IT FOUND GIVES THE TEXT THE PORTAL SERVES, character for character, in every heading and body of every page
	 * in both languages, and changes exactly the sections it names and no other: the one section of the president's word, in both
	 * languages.
	 */
	@Test
	void v120OverTheTextItFoundGivesTheTextThePortalServesAndChangesNothingElse() {
		Map<String, String> finished = everyText();

		theTextAsItStoodBeforeV120();

		Map<String, String> before = everyText();

		assertThat(before).as("putting the text back changed nothing, so this measures nothing").isNotEqualTo(finished);

		v120();

		Map<String, String> after = everyText();

		assertThat(after).as("V120 over the text it found does not give the text the portal serves").isEqualTo(finished);

		List<String> changed = before.keySet().stream().filter(key -> !before.get(key).equals(after.get(key))).toList();

		assertThat(changed).as("V120 changed a different set of sections than the ones its edits name")
				.containsExactlyInAnyOrderElementsOf(EVERY_SECTION_IT_NAMES);
	}

	/**
	 * V120 OVER THE FINISHED TEXT STOPS AND LISTS EVERY EDIT, one line each: the old text is found zero times and the new text is
	 * found already there, so nothing is edited a second time. The finished text is the text the portal serves, unchanged by the
	 * refused run.
	 */
	@Test
	void v120RunAgainOverTheFinishedTextStopsAndListsEveryEdit() {
		Map<String, String> finished = everyText();

		jdbc.execute("savepoint before_the_refusal");

		PSQLException error = v120Refused();

		jdbc.execute("rollback to savepoint before_the_refusal");

		assertThat(error.getServerErrorMessage().getMessage())
				.contains("the written pages were not edited")
				.contains(theNumberOfEditsV120Makes() + " of " + theNumberOfEditsV120Makes() + " edits");
		assertThat(error.getServerErrorMessage().getDetail().lines().toList())
				.as("V120 does not report one line for every edit it makes")
				.containsExactly(
						"PRES-01 ranking @ rec-predsednika #1 sr: found 0 times, and its new text is already there",
						"PRES-01 ranking @ rec-predsednika #1 en: found 0 times, and its new text is already there",
						"PRES-02 comma @ rec-predsednika #1 sr: found 0 times, and its new text is already there",
						"PRES-03 membership @ rec-predsednika #1 sr: found 0 times, and its new text is already there",
						"PRES-03 membership @ rec-predsednika #1 en: found 0 times, and its new text is already there",
						"PRES-04 address @ rec-predsednika #1 en: found 0 times, and its new text is already there");
		assertThat(everyText()).as("a refused V120 changed a page").isEqualTo(finished);
	}

	/**
	 * AN OLD TEXT THAT IS NOT THERE STOPS V120 and says which, in each language, and an old text that stands twice is in the same
	 * report: the statement is rolled back with nothing changed, and the other four edits, which found their text, are in it too.
	 */
	@Test
	void anOldTextThatIsNotThereAndOneThatStandsTwiceAreBothReportedAndNothingIsChanged() {
		theTextAsItStoodBeforeV120();

		TheWrittenPagesBeforeV71.Edit twice = edit("PRES-02 comma", "sr");
		TheWrittenPagesBeforeV71.Edit missing = edit("PRES-04 address", "en");

		setBody(PRESIDENT, 1, "sr", bodyOf(PRESIDENT, 1, "sr") + "\n" + twice.oldText());
		setBody(PRESIDENT, 1, "en", bodyOf(PRESIDENT, 1, "en").replace(missing.oldText(), "gone"));

		Map<String, String> before = everyText();

		jdbc.execute("savepoint before_the_refusal");

		PSQLException error = v120Refused();

		jdbc.execute("rollback to savepoint before_the_refusal");

		assertThat(error.getServerErrorMessage().getMessage()).contains("2 of " + theNumberOfEditsV120Makes() + " edits");
		assertThat(error.getServerErrorMessage().getDetail().lines().toList())
				.as("the report must name both problems and the four edits that were fine")
				.hasSize(theNumberOfEditsV120Makes())
				.contains("PRES-02 comma @ rec-predsednika #1 sr: found 2 times",
						"PRES-04 address @ rec-predsednika #1 en: found 0 times",
						"PRES-01 ranking @ rec-predsednika #1 sr: found once",
						"PRES-01 ranking @ rec-predsednika #1 en: found once",
						"PRES-03 membership @ rec-predsednika #1 sr: found once",
						"PRES-03 membership @ rec-predsednika #1 en: found once");
		assertThat(everyText()).as("a refused V120 changed a page").isEqualTo(before);
	}

	/**
	 * A DATABASE WHOSE PRESIDENT'S WORD IS NOT THE ONE V95 AND V107 LEFT STOPS V120 in each language, and not only where one phrase is
	 * reworded: the English address stands without the comma in one case, and the Serbian ranking sentence is reworded in the other.
	 */
	@Test
	void aWordThatIsNotTheOneTheEarlierMigrationsLeftStopsV120InsteadOfSkippingTheEdit() {
		theTextAsItStoodBeforeV120();

		setBody(PRESIDENT, 1, "sr", bodyOf(PRESIDENT, 1, "sr").replace("vertikalnih nagiba", "vertikalnog nagiba"));
		setBody(PRESIDENT, 1, "en", bodyOf(PRESIDENT, 1, "en").replace("write to us at, [info@", "write to us at [info@"));

		Map<String, String> before = everyText();

		jdbc.execute("savepoint before_the_refusal");

		PSQLException error = v120Refused();

		jdbc.execute("rollback to savepoint before_the_refusal");

		assertThat(error.getServerErrorMessage().getMessage()).contains("2 of " + theNumberOfEditsV120Makes() + " edits");
		assertThat(error.getServerErrorMessage().getDetail().lines().toList())
				.contains("PRES-01 ranking @ rec-predsednika #1 sr: found 0 times",
						"PRES-04 address @ rec-predsednika #1 en: found 0 times, and its new text is already there");
		assertThat(everyText()).as("a refused V120 changed a page").isEqualTo(before);
	}

	/** A SECTION THAT ALREADY CARRIES THE NEW TEXT BESIDE THE OLD TEXT STOPS V120, whatever the old text finds. */
	@Test
	void aNewTextThatIsAlreadyThereBesideTheOldOneStopsV120() {
		theTextAsItStoodBeforeV120();

		setBody(PRESIDENT, 1, "en", bodyOf(PRESIDENT, 1, "en") + "\n" + edit("PRES-03 membership", "en").newText());

		jdbc.execute("savepoint before_the_refusal");

		PSQLException error = v120Refused();

		jdbc.execute("rollback to savepoint before_the_refusal");

		assertThat(error.getServerErrorMessage().getMessage()).contains("1 of " + theNumberOfEditsV120Makes() + " edits");
		assertThat(error.getServerErrorMessage().getDetail())
				.contains("PRES-03 membership @ rec-predsednika #1 en: found once, and its new text is already there");
	}

	/**
	 * THE ENGLISH PHRASE IS NOT LOOKED FOR IN THE SERBIAN TEXT, nor the Serbian in the English: each language is edited in its own
	 * section and the phrase goes in no other, so each new phrase stands once, in its own language.
	 */
	@Test
	void eachLanguageGetsItsOwnWordsInItsOwnText() {
		theTextAsItStoodBeforeV120();

		v120();

		assertThat(bodyOf(PRESIDENT, 1, "sr"))
				.containsOnlyOnce(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_RANKING_IN_SERBIAN)
				.doesNotContain(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_RANKING_IN_ENGLISH)
				.doesNotContain(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_MEMBERSHIP_IN_ENGLISH);
		assertThat(bodyOf(PRESIDENT, 1, "en"))
				.containsOnlyOnce(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_RANKING_IN_ENGLISH)
				.doesNotContain(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_RANKING_IN_SERBIAN)
				.doesNotContain(TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest.THE_MEMBERSHIP_IN_SERBIAN);
	}
}
