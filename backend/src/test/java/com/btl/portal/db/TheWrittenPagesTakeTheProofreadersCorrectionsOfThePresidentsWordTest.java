package com.btl.portal.db;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE PRESIDENT'S WORD TAKES THE PROOFREADER'S CORRECTIONS, IN BOTH LANGUAGES, AND NOTHING ELSE OF ANY PAGE MOVES (V120, owner,
 * 13.12.2026, PDL, the entry „„Reč predsednika” dobija ispravke, i na portalu i u FB objavi”; the English was approved the same day).
 *
 * <p><b>What is held here, and what is held elsewhere.</b> {@code PageApiTest} compares the Serbian answer of this server with the
 * words of {@code frontend/src/test/mock/pages.json}, and {@code writtenVerification.test.ts} holds that fixture to the snapshot, so a
 * Serbian letter changed in V120 fails there. The English is held by nothing else, so the whole English body is written out here as
 * well. What neither can say is COMPANY: that each old phrase is gone from the page and not left beside the new one, that the three
 * sentences were corrected in the one section that holds them and in no other text of any page, that the page keeps what the owner
 * said stays (the sentence „piši nam”, the straight quotation marks of the portal, the heading and the signature), and that it still
 * carries no sign-off, so that no day had to move.
 *
 * <p>What V120 does to a text that is already there is asked by
 * {@link TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordCarriedOverTest}.
 */
class TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest extends DatabaseTest {

	static final String PRESIDENT = "rec-predsednika";

	static final String THE_OLD_RANKING_IN_SERBIAN = "Rangiranje takmičara zavisi od brzine za koju takmičari pređu deonicu određene dužine"
			+ " i vertikalnih nagiba";
	static final String THE_RANKING_IN_SERBIAN = "Rangiranje zavisi od vremena za koje učesnici pređu deonicu određene dužine"
			+ " i visinske razlike";
	static final String THE_OLD_COMMA_IN_SERBIAN = "o maratonu, krosu, ili bilo kojem";
	static final String THE_COMMA_IN_SERBIAN = "o maratonu, krosu ili bilo kojem";
	static final String THE_OLD_MEMBERSHIP_IN_SERBIAN = "ali članstvo zavisi isključivo od toga koliko";
	static final String THE_MEMBERSHIP_IN_SERBIAN = "ali članstvo se zasniva isključivo na tome koliko";

	static final String THE_OLD_RANKING_IN_ENGLISH = "Competitors are ranked by the speed at which they cover a stretch of a set length"
			+ " and vertical climb, whether at a marathon, a cross-country race, or any other";
	static final String THE_RANKING_IN_ENGLISH = "Ranking depends on the time participants take to cover a stretch of a set length and"
			+ " elevation difference, whether at a marathon, a cross-country race or any other";
	static final String THE_OLD_MEMBERSHIP_IN_ENGLISH = "but membership depends solely on how ready";
	static final String THE_MEMBERSHIP_IN_ENGLISH = "but membership rests solely on how ready";
	static final String THE_OLD_ADDRESS_IN_ENGLISH = "write to us at, [info@";
	static final String THE_ADDRESS_IN_ENGLISH = "write to us at [info@";

	/** The whole Serbian body, as the portal serves it: the owner's three corrections, and the rest as it stood. */
	static final String THE_WHOLE_BODY_IN_SERBIAN = "Sportsko udruženje \"BTL\", pod popularnim imenom Balkanska trkačka liga, godinama je"
			+ " okupljalo i okupljaće neke od najboljih rekreativnih i poluprofesionalnih trkača u regionu. " + THE_RANKING_IN_SERBIAN
			+ ", bilo da se radi " + THE_COMMA_IN_SERBIAN + " drugom organizovanom pešačkom ili trkačkom događaju.\n\n"
			+ "Liga je namenjena svima koji žele da iskuse draž takmičenja, " + THE_MEMBERSHIP_IN_SERBIAN
			+ " je svako spreman da stavi fer-plej i brigu o svojim kolegama na prvo mesto.\n\n"
			+ "Kompletan [pravilnik](/pravilnik) za tekuću sezonu stoji na portalu, a za dodatne informacije piši nam na"
			+ " [info@balkanskatrkackaliga.net](mailto:info@balkanskatrkackaliga.net).\n\n"
			+ "**Nikola Minić**\nPredsednik Udruženja";

	/** The whole English body, as the portal serves it. */
	static final String THE_WHOLE_BODY_IN_ENGLISH = "The Sports Association \"BTL,\" popularly known as the Balkanska trkačka liga, has for"
			+ " years brought together, and will keep bringing together, some of the best recreational and semi-professional runners in"
			+ " the region. " + THE_RANKING_IN_ENGLISH + " organized walking or running event.\n\n"
			+ "The league is meant for everyone who wants to experience the thrill of competition, " + THE_MEMBERSHIP_IN_ENGLISH
			+ " each person is to put fair play and consideration for their fellow competitors first.\n\n"
			+ "The complete [rulebook](/pravilnik) for the current season is available on the portal, and for any further information "
			+ THE_ADDRESS_IN_ENGLISH + "balkanskatrkackaliga.net](mailto:info@balkanskatrkackaliga.net).\n\n"
			+ "**Nikola Minić**\nPresident of the Association";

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

	/** Every heading and body of both tables, by page, place and language, so two readings compare row by row. */
	private Map<String, String> everyTextByPlace() {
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

	/** THE SERBIAN BODY IS THE OWNER'S TEXT, each correction once and each old phrase gone. */
	@Test
	void theSerbianWordHasTheThreeCorrectionsAndNoneOfTheOldPhrases() {
		String body = bodyOf(PRESIDENT, 1, "sr");

		assertThat(body).containsOnlyOnce(THE_RANKING_IN_SERBIAN).containsOnlyOnce(THE_COMMA_IN_SERBIAN)
				.containsOnlyOnce(THE_MEMBERSHIP_IN_SERBIAN);
		assertThat(body).doesNotContain(THE_OLD_RANKING_IN_SERBIAN).doesNotContain(THE_OLD_COMMA_IN_SERBIAN)
				.doesNotContain(THE_OLD_MEMBERSHIP_IN_SERBIAN);
		assertThat(body).isEqualTo(THE_WHOLE_BODY_IN_SERBIAN);
	}

	/** THE ENGLISH BODY IS THE OWNER'S TEXT, each correction once and each old phrase gone, the comma before the address included. */
	@Test
	void theEnglishWordHasTheThreeCorrectionsAndNoneOfTheOldPhrases() {
		String body = bodyOf(PRESIDENT, 1, "en");

		assertThat(body).containsOnlyOnce(THE_RANKING_IN_ENGLISH).containsOnlyOnce(THE_MEMBERSHIP_IN_ENGLISH)
				.containsOnlyOnce(THE_ADDRESS_IN_ENGLISH);
		assertThat(body).doesNotContain(THE_OLD_RANKING_IN_ENGLISH).doesNotContain(THE_OLD_MEMBERSHIP_IN_ENGLISH)
				.doesNotContain(THE_OLD_ADDRESS_IN_ENGLISH);
		assertThat(body).isEqualTo(THE_WHOLE_BODY_IN_ENGLISH);
	}

	/**
	 * WHAT THE OWNER SAID STAYS, stays: „piši nam” (and not „pišite”), the straight quotation marks of the portal (and not the
	 * half-quotation marks of the Facebook post), the heading of the page in both languages, and no sign-off in either language, so that
	 * no day had to move.
	 */
	@Test
	void whatTheOwnerSaidStaysIsStillThere() {
		String serbian = bodyOf(PRESIDENT, 1, "sr");

		assertThat(serbian).contains("piši nam na [info@").doesNotContain("pišite").contains("Sportsko udruženje \"BTL\"")
				.doesNotContain("‚").doesNotContain("’").doesNotContain("Poslednja izmena");
		assertThat(bodyOf(PRESIDENT, 1, "en")).doesNotContain("Last amended");
		assertThat(db.sql("select s.heading from static_page_section s join static_page p on p.id = s.page_id where p.slug = :slug")
				.param("slug", PRESIDENT).query(String.class).single()).isEqualTo("Reč predsednika");
		assertThat(db.sql("select t.heading from static_page_section_translation t join static_page_section s on s.id = t.section_id"
				+ " join static_page p on p.id = s.page_id where p.slug = :slug and t.language = 'en'")
				.param("slug", PRESIDENT).query(String.class).single()).isEqualTo("President's word");
	}

	/** THE NEW PHRASES STAND IN THE ONE SECTION OF EACH LANGUAGE THAT HOLDS THEM AND IN NO OTHER TEXT OF ANY PAGE. */
	@Test
	void theCorrectedPhrasesStandInTheOneSectionOfEachLanguageAndNowhereElse() {
		List<String> places = db.sql("select place from (select p.slug || ' #' || s.position || ' sr' as place, s.body"
						+ " from static_page_section s join static_page p on p.id = s.page_id"
						+ " union all select p.slug || ' #' || s.position || ' ' || t.language, t.body"
						+ " from static_page_section_translation t join static_page_section s on s.id = t.section_id"
						+ " join static_page p on p.id = s.page_id) every_text"
						+ " where body like '%visinske razlike%' or body like '%se zasniva isključivo%'"
						+ " or body like '%Ranking depends on the time%' or body like '%membership rests solely%'"
						+ " order by place")
				.query(String.class).list();

		assertThat(places).containsExactly(PRESIDENT + " #1 en", PRESIDENT + " #1 sr");
	}

	/**
	 * V120 TOUCHES NOTHING OUTSIDE ITS OWN LIST OF EDITS, asked as behaviour: with V120 undone (by the reverse of the edits it names),
	 * every heading and body of both tables is what it is with it applied, except the one section of the president's word in both
	 * languages, and those differ only by the six edits. THE LIMIT, known: a change V120 made to a text it does not name has no
	 * reverse here, so it is the same in both readings and passes; that "nothing else" is held by the chain over V71, which reads every
	 * later migration against the text V71 left.
	 */
	@Test
	void everyOtherTextIsTheSameWithV120UndoneAsWithItApplied() {
		Map<String, String> applied = everyTextByPlace();

		TheWrittenPagesBeforeV71.undoBodyEdits(db, "120");

		Map<String, String> undone = everyTextByPlace();

		assertThat(undone).as("undoing V120 changed nothing, so this measures nothing").isNotEqualTo(applied);
		assertThat(undone.keySet()).isEqualTo(applied.keySet());

		List<String> changed = applied.keySet().stream().filter(key -> !applied.get(key).equals(undone.get(key))).toList();

		assertThat(changed).containsExactlyInAnyOrder(PRESIDENT + " #1 sr", PRESIDENT + " #1 en");

		assertThat(undone.get(PRESIDENT + " #1 sr"))
				.isEqualTo(applied.get(PRESIDENT + " #1 sr").replace(THE_RANKING_IN_SERBIAN, THE_OLD_RANKING_IN_SERBIAN)
						.replace(THE_COMMA_IN_SERBIAN, THE_OLD_COMMA_IN_SERBIAN)
						.replace(THE_MEMBERSHIP_IN_SERBIAN, THE_OLD_MEMBERSHIP_IN_SERBIAN));
		assertThat(undone.get(PRESIDENT + " #1 en"))
				.isEqualTo(applied.get(PRESIDENT + " #1 en").replace(THE_RANKING_IN_ENGLISH, THE_OLD_RANKING_IN_ENGLISH)
						.replace(THE_MEMBERSHIP_IN_ENGLISH, THE_OLD_MEMBERSHIP_IN_ENGLISH)
						.replace(THE_ADDRESS_IN_ENGLISH, THE_OLD_ADDRESS_IN_ENGLISH));
	}

	/** V120 CARRIES THE SIX EDITS THE OWNER APPROVED, three in each language, and no other: each written between two $old$ marks. */
	@Test
	void theMigrationNamesTheSixEditsAndOnlyThose() {
		String sql = migrationSql("120");

		assertThat(sql.split("\\$old\\$", -1).length - 1)
				.as("V120 carries an edit this file does not name (or this file names one V120 lacks)").isEqualTo(6 * 2);

		List<TheWrittenPagesBeforeV71.Edit> edits = TheWrittenPagesBeforeV71.bodyEditsOf(sql);

		assertThat(edits).hasSize(6);
		assertThat(edits).extracting(TheWrittenPagesBeforeV71.Edit::slug).containsOnly(PRESIDENT);
		assertThat(edits).filteredOn(edit -> edit.language().equals("sr")).extracting(TheWrittenPagesBeforeV71.Edit::oldText)
				.containsExactlyInAnyOrder(THE_OLD_RANKING_IN_SERBIAN, THE_OLD_COMMA_IN_SERBIAN, THE_OLD_MEMBERSHIP_IN_SERBIAN);
		assertThat(edits).filteredOn(edit -> edit.language().equals("en")).extracting(TheWrittenPagesBeforeV71.Edit::oldText)
				.containsExactlyInAnyOrder(THE_OLD_RANKING_IN_ENGLISH, THE_OLD_MEMBERSHIP_IN_ENGLISH, THE_OLD_ADDRESS_IN_ENGLISH);
		assertThat(edits).filteredOn(edit -> edit.language().equals("sr")).extracting(TheWrittenPagesBeforeV71.Edit::newText)
				.containsExactlyInAnyOrder(THE_RANKING_IN_SERBIAN, THE_COMMA_IN_SERBIAN, THE_MEMBERSHIP_IN_SERBIAN);
		assertThat(edits).filteredOn(edit -> edit.language().equals("en")).extracting(TheWrittenPagesBeforeV71.Edit::newText)
				.containsExactlyInAnyOrder(THE_RANKING_IN_ENGLISH, THE_MEMBERSHIP_IN_ENGLISH, THE_ADDRESS_IN_ENGLISH);
	}
}
