package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * EVERY CONSTRAINT OF THE FIVE TABLES OF V129 WITH THE ROW THAT BREAKS IT, AND WHAT THE THREE TRIGGERS LET THROUGH.
 *
 * <p>The shape is {@link StaticPageConstraintsTest}'s. Every case writes beside a second version of the rulebook that
 * this transaction wrote, published on 10 March 2027 and in force from 1 April, because the words of a version can only
 * be written in the transaction that writes it; the version V129 carried stands beside it and is the one the cases about
 * a published version reach for.
 */
class PageVersionConstraintsTest extends DatabaseTest {

	static final List<String> TABLES = List.of("page_version", "page_version_translation", "page_version_section",
			"page_version_section_translation", "page_draft");

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, "\"" + constraint + "\"", sql);
		}

		static Violation notNull(String table, String column, String sql) {
			return new Violation(table + "_" + column + "_not_null",
					"null value in column \"" + column + "\" of relation \"" + table + "\"", sql);
		}

		@Override
		public String toString() {
			return constraint;
		}
	}

	private static final String THE_PAGE = "(select id from static_page where slug = 'pravilnik')";

	private static final String THE_FIRST = "(select id from page_version where number = 1 and page_id = " + THE_PAGE + ")";

	private static final String THE_SECOND = "(select id from page_version where number = 2 and page_id = " + THE_PAGE + ")";

	private static final String THE_SECTION = "(select id from page_version_section where key = 's1' and version_id = "
			+ THE_SECOND + ")";

	private static final String AN_ACCOUNT = "(select id from account where email = 'urednik-strana@primer.rs')";

	@BeforeEach
	void aSecondVersionThisTransactionWrote() {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Urednik', 'Strana',"
				+ " 'urednik-strana@primer.rs', (select id from role where code = 'moderator'))").update();
		assertThat(db.sql(version("2, 'Pravilnik', timestamptz '2027-03-10 12:00:00+01', " + AN_ACCOUNT
				+ ", 'Urednik Strana', date '2027-04-01', null, false, null, null, null")).update()).isOne();
		db.sql("insert into page_version_section (version_id, position, key, heading, body) values (" + THE_SECOND
				+ ", 1, 's1', 'Naslov', 'Tekst')").update();
	}

	private static String version(String values) {
		return "insert into page_version (page_id, number, title, published_at, published_by, published_by_name, valid_from,"
				+ " note, material, withdrawn_at, withdrawn_by, withdrawn_by_name) values (" + THE_PAGE + ", " + values + ")";
	}

	/** A third version with one thing changed; the names of the columns are what stands between the braces. */
	private static String third(String field, String value) {
		String good = "{number:3}, {title:'T'}, {at:timestamptz '2027-03-10 12:00:00+01'}, {by:null}, {name:'U S'},"
				+ " {from:date '2027-04-01'}, {note:null}, {material:false}, {gone:null}, {goneBy:null}, {goneName:null}";

		assertThat(good).contains("{" + field + ":");

		return version(good.replaceAll("\\{" + field + ":[^}]*}", value.replace("$", "\\$")).replaceAll("\\{[A-Za-z]+:([^}]*)}", "$1"));
	}

	private static String withdrawn(String at, String by, String name) {
		return "update page_version set withdrawn_at = " + at + ", withdrawn_by = " + by + ", withdrawn_by_name = " + name
				+ " where id = " + THE_SECOND;
	}

	private static String translation(String values) {
		return "insert into page_version_translation (version_id, language, title) values (" + values + ")";
	}

	private static String section(String values) {
		return "insert into page_version_section (version_id, position, key, heading, body, gallery) values (" + values + ")";
	}

	private static String words(String values) {
		return "insert into page_version_section_translation (section_id, language, heading, body, origin, follows_original)"
				+ " values (" + values + ")";
	}

	private static String draft(String values) {
		return "insert into page_draft (page_id, based_on, content, saved_at, saved_by, saved_by_name) values (" + values + ")";
	}

	private static final String GOOD_DRAFT = draft(THE_PAGE + ", " + THE_SECOND + ", '{}', now(), null, 'U S'");

	static List<Violation> violations() {
		return List.of(
				Violation.of("page_version_pk", "insert into page_version (id, page_id, number, title, published_at,"
						+ " published_by_name, valid_from) select id, page_id, 3, 'T', timestamptz '2027-03-10 12:00:00+01', 'U S',"
						+ " date '2027-04-01' from page_version where number = 2"),
				Violation.of("page_version_page_fk", "insert into page_version (page_id, number, title, published_at)"
						+ " values (-1, 1, 'T', now())"),
				Violation.of("page_version_number_unique", third("number", "2")),
				Violation.of("page_version_of_its_page_unique", "alter table page_version drop constraint page_version_pk cascade;"
						+ " alter table page_version drop constraint page_version_number_unique;"
						+ " insert into page_version (id, page_id, number, title, published_at, published_by_name, valid_from)"
						+ " select id, page_id, 3, 'T', timestamptz '2027-03-10 12:00:00+01', 'U S', date '2027-04-01'"
						+ " from page_version where number = 2"),
				Violation.of("page_version_published_by_fk", third("by", "-1")),
				Violation.of("page_version_withdrawn_by_fk", withdrawn("timestamptz '2027-03-11 12:00:00+01'", "-1", "'U S'")),
				Violation.of("page_version_number_positive", third("number", "0")),
				Violation.of("page_version_title_not_blank", third("title", "' '")),
				Violation.of("page_version_note_shape", third("note", "' '")),
				Violation.of("page_version_note_shape", third("note", "repeat('a', 301)")),
				Violation.of("page_version_published_by_name_not_blank", third("name", "' '")),
				Violation.of("page_version_only_the_carried_one_has_no_day",
						version("3, 'T', now(), null, null, null, null, false, null, null, null")),
				Violation.of("page_version_says_who_exactly_when_it_says_since_when", third("name", "null")),
				Violation.of("page_version_an_account_goes_with_its_name",
						"insert into page_version (page_id, number, title, published_at, published_by)"
								+ " select id, 1, 'T', now(), " + AN_ACCOUNT + " from a_page_of_its_own"),
				/* 31 March 23:30 in Belgrade is 21:30 UTC, and 22:30 UTC is already 1 April there. */
				Violation.of("page_version_never_in_force_before_it_was_published",
						third("at", "timestamptz '2027-04-01 22:30:00+00'")),
				Violation.of("page_version_withdrawn_only_before_its_day",
						withdrawn("timestamptz '2027-03-31 22:30:00+00'", "null", "'U S'")),
				Violation.of("page_version_withdrawn_only_before_its_day", "update page_version set withdrawn_at = now(),"
						+ " withdrawn_by_name = 'U S' where id = " + THE_FIRST),
				Violation.of("page_version_withdrawn_after_it_was_published",
						withdrawn("timestamptz '2027-03-10 11:59:59+01'", "null", "'U S'")),
				Violation.of("page_version_a_withdrawal_says_who",
						withdrawn("timestamptz '2027-03-11 12:00:00+01'", "null", "null")),
				Violation.of("page_version_only_a_withdrawal_has_a_withdrawer", third("goneBy", AN_ACCOUNT)),
				Violation.of("page_version_withdrawn_by_name_not_blank",
						withdrawn("timestamptz '2027-03-11 12:00:00+01'", "null", "' '")),
				Violation.notNull("page_version", "id", "insert into page_version (id, page_id, number, title, published_at)"
						+ " values (null, " + THE_PAGE + ", 1, 'T', now())"),
				Violation.notNull("page_version", "page_id", "insert into page_version (page_id, number, title, published_at)"
						+ " values (null, 1, 'T', now())"),
				Violation.notNull("page_version", "number", third("number", "null")),
				Violation.notNull("page_version", "title", third("title", "null")),
				Violation.notNull("page_version", "published_at", third("at", "null")),
				Violation.notNull("page_version", "material", third("material", "null")),

				Violation.of("page_version_translation_pk", "insert into page_version_translation (id, version_id, language,"
						+ " title) values (-5, " + THE_SECOND + ", 'en', 'T'), (-5, " + THE_SECOND + ", 'de', 'T')"),
				Violation.of("page_version_translation_version_fk", translation("-1, 'en', 'T'")),
				Violation.of("page_version_translation_once_per_language", translation(THE_SECOND + ", 'en', 'T'), (" + THE_SECOND + ", 'en', 'U'")),
				Violation.of("page_version_translation_not_serbian", translation(THE_SECOND + ", 'sr', 'T'")),
				Violation.of("page_version_translation_language_shape", translation(THE_SECOND + ", 'EN', 'T'")),
				Violation.of("page_version_translation_title_not_blank", translation(THE_SECOND + ", 'en', ' '")),
				Violation.notNull("page_version_translation", "id", "insert into page_version_translation (id, version_id,"
						+ " language, title) values (null, " + THE_SECOND + ", 'en', 'T')"),
				Violation.notNull("page_version_translation", "version_id", translation("null, 'en', 'T'")),
				Violation.notNull("page_version_translation", "language", translation(THE_SECOND + ", null, 'T'")),
				Violation.notNull("page_version_translation", "title", translation(THE_SECOND + ", 'en', null")),

				Violation.of("page_version_section_pk", "insert into page_version_section (id, version_id, position, key,"
						+ " heading, body) values (" + THE_SECTION + ", " + THE_SECOND + ", 2, 's2', 'N', 'T')"),
				Violation.of("page_version_section_version_fk", section("-1, 2, 's2', 'N', 'T', null")),
				Violation.of("page_version_section_position_unique", section(THE_SECOND + ", 1, 's2', 'N', 'T', null")),
				Violation.of("page_version_section_key_unique", section(THE_SECOND + ", 2, 's1', 'N', 'T', null")),
				Violation.of("page_version_section_position_positive", section(THE_SECOND + ", 0, 's2', 'N', 'T', null")),
				Violation.of("page_version_section_key_shape", section(THE_SECOND + ", 2, 'S 2', 'N', 'T', null")),
				Violation.of("page_version_section_key_shape", section(THE_SECOND + ", 2, repeat('a', 41), 'N', 'T', null")),
				Violation.of("page_version_section_heading_not_blank", section(THE_SECOND + ", 2, 's2', ' ', 'T', null")),
				Violation.of("page_version_section_gallery_known", section(THE_SECOND + ", 2, 's2', 'N', 'T', 'statute'")),
				Violation.notNull("page_version_section", "id", "insert into page_version_section (id, version_id, position,"
						+ " key, heading, body) values (null, " + THE_SECOND + ", 2, 's2', 'N', 'T')"),
				Violation.notNull("page_version_section", "version_id", section("null, 2, 's2', 'N', 'T', null")),
				Violation.notNull("page_version_section", "position", section(THE_SECOND + ", null, 's2', 'N', 'T', null")),
				Violation.notNull("page_version_section", "key", section(THE_SECOND + ", 2, null, 'N', 'T', null")),
				Violation.notNull("page_version_section", "heading", section(THE_SECOND + ", 2, 's2', null, 'T', null")),
				Violation.notNull("page_version_section", "body", section(THE_SECOND + ", 2, 's2', 'N', null, null")),

				Violation.of("page_version_section_translation_pk", "insert into page_version_section_translation (id,"
						+ " section_id, language, heading, body) values (-5, " + THE_SECTION + ", 'en', 'N', 'T'), (-5, "
						+ THE_SECTION + ", 'de', 'N', 'T')"),
				Violation.of("page_version_section_translation_section_fk", words("-1, 'en', 'N', 'T', 'person', true")),
				Violation.of("page_version_section_translation_once_per_language", words(THE_SECTION
						+ ", 'en', 'N', 'T', 'person', true), (" + THE_SECTION + ", 'en', 'M', 'T', 'person', true")),
				Violation.of("page_version_section_translation_not_serbian", words(THE_SECTION + ", 'sr', 'N', 'T', 'person', true")),
				Violation.of("page_version_section_translation_language_shape", words(THE_SECTION + ", 'e', 'N', 'T', 'person', true")),
				Violation.of("page_version_section_translation_heading_not_blank", words(THE_SECTION + ", 'en', ' ', 'T', 'person', true")),
				Violation.of("page_version_section_translation_body_not_blank", words(THE_SECTION + ", 'en', 'N', ' ', 'person', true")),
				Violation.of("page_version_section_translation_origin_known", words(THE_SECTION + ", 'en', 'N', 'T', 'nobody', true")),
				Violation.notNull("page_version_section_translation", "id", "insert into page_version_section_translation (id,"
						+ " section_id, language, heading, body) values (null, " + THE_SECTION + ", 'en', 'N', 'T')"),
				Violation.notNull("page_version_section_translation", "section_id", words("null, 'en', 'N', 'T', 'person', true")),
				Violation.notNull("page_version_section_translation", "language", words(THE_SECTION + ", null, 'N', 'T', 'person', true")),
				Violation.notNull("page_version_section_translation", "heading", words(THE_SECTION + ", 'en', null, 'T', 'person', true")),
				Violation.notNull("page_version_section_translation", "body", words(THE_SECTION + ", 'en', 'N', null, 'person', true")),
				Violation.notNull("page_version_section_translation", "origin", words(THE_SECTION + ", 'en', 'N', 'T', null, true")),
				Violation.notNull("page_version_section_translation", "follows_original", words(THE_SECTION + ", 'en', 'N', 'T', 'person', null")),

				Violation.of("page_draft_pk", GOOD_DRAFT + ", (" + THE_PAGE + ", " + THE_SECOND + ", '{}', now(), null, 'U S')"),
				Violation.of("page_draft_page_fk", "alter table page_draft drop constraint page_draft_based_on_fk; "
						+ draft("-1, " + THE_SECOND + ", '{}', now(), null, 'U S'")),
				/* A version there is, of another page. */
				Violation.of("page_draft_based_on_fk", draft("(select id from static_page where slug = 'rec-predsednika'), "
						+ THE_SECOND + ", '{}', now(), null, 'U S'")),
				Violation.of("page_draft_saved_by_fk", draft(THE_PAGE + ", " + THE_SECOND + ", '{}', now(), -1, 'U S'")),
				Violation.of("page_draft_revision_unique", "insert into page_draft (page_id, revision, based_on, content,"
						+ " saved_at, saved_by_name) select v.page_id, 5, v.id, '{}', now(), 'U S' from page_version v"
						+ " where v.number = 1"),
				Violation.of("page_draft_saved_by_name_not_blank", draft(THE_PAGE + ", " + THE_SECOND + ", '{}', now(), null, ' '")),
				Violation.notNull("page_draft", "page_id", draft("null, " + THE_SECOND + ", '{}', now(), null, 'U S'")),
				Violation.notNull("page_draft", "revision", "insert into page_draft (page_id, revision, based_on, content,"
						+ " saved_at, saved_by_name) values (" + THE_PAGE + ", null, " + THE_SECOND + ", '{}', now(), 'U S')"),
				Violation.notNull("page_draft", "based_on", draft(THE_PAGE + ", null, '{}', now(), null, 'U S'")),
				Violation.notNull("page_draft", "content", draft(THE_PAGE + ", " + THE_SECOND + ", null, now(), null, 'U S'")),
				Violation.notNull("page_draft", "saved_at", draft(THE_PAGE + ", " + THE_SECOND + ", '{}', null, null, 'U S'")),
				Violation.notNull("page_draft", "saved_by_name", draft(THE_PAGE + ", " + THE_SECOND + ", '{}', now(), null, null")));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		db.sql("create temporary table a_page_of_its_own (id bigint) on commit drop").update();
		db.sql("with made as (insert into static_page (slug, title) values ('svoja-strana', 'S') returning id)"
				+ " insert into a_page_of_its_own select id from made").update();

		String[] statements = violation.sql().split("; ?");

		for (int one = 0; one < statements.length - 1; one++) {
			db.sql(statements[one]).update();
		}

		assertThatThrownBy(() -> db.sql(statements[statements.length - 1]).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	@Test
	void everyConstraintOnTheFiveTablesHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
						+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();

		assertThat(declared).isNotEmpty();
		assertThat(violations().stream().map(Violation::constraint).collect(Collectors.toSet()))
				.isEqualTo(Set.copyOf(declared));
	}

	@Test
	void aRowThatBreaksNothingIsTaken() {
		for (String good : List.of(third("note", "'Ispravka u članu 11'"),
				translation(THE_SECOND + ", 'en', 'Rulebook'"), section(THE_SECOND + ", 2, 'a-1', 'N', 'T', 'ducats'"),
				words(THE_SECTION + ", 'en', 'N', 'T', 'machine', false"), GOOD_DRAFT,
				/* The last moment of 31 March in Belgrade. */
				"delete from page_draft", withdrawn("timestamptz '2027-03-31 21:59:59+00'", AN_ACCOUNT, "'Urednik Strana'"))) {
			assertThat(db.sql(good).update()).as(good).isOne();
		}
	}

	/** Of a version this transaction wrote, and of the one that was there: the version, its words, in any way. */
	@ParameterizedTest
	@ValueSource(strings = {
			"delete from page_version where id = " + THE_FIRST, "delete from page_version where id = " + THE_SECOND,
			"update page_version set title = 'Drugo' where id = " + THE_FIRST,
			"update page_version set valid_from = date '2027-05-01' where id = " + THE_SECOND,
			"update page_version set number = 7 where id = " + THE_SECOND,
			"update page_version set published_by_name = 'Neko Drugi' where id = " + THE_SECOND,
			"update page_version set published_by = (select min(id) from account where email <> 'urednik-strana@primer.rs') where id = " + THE_FIRST,
			"update page_version set withdrawn_by = " + AN_ACCOUNT + " where id = " + THE_SECOND,
			"update page_version set title = 'Drugo', withdrawn_at = timestamptz '2027-03-11 12:00:00+01', withdrawn_by_name = 'U S' where id = " + THE_SECOND,
			"update page_version_section set body = 'Drugo' where id = " + THE_SECTION,
			"update page_version_section set body = body || ' ' where version_id = " + THE_FIRST,
			"delete from page_version_section where version_id = " + THE_FIRST,
			"update page_version_translation set title = 'Other' where version_id = " + THE_FIRST,
			"delete from page_version_translation where version_id = " + THE_FIRST,
			"update page_version_section_translation set follows_original = false",
			"delete from page_version_section_translation",
			"insert into page_version_section (version_id, position, key, heading, body) values (" + THE_FIRST + ", 99, 'x', 'N', 'T')",
			"insert into page_version_translation (version_id, language, title) values (" + THE_FIRST + ", 'de', 'T')",
			"insert into page_version_section_translation (section_id, language, heading, body) select id, 'de', 'N', 'T'"
					+ " from page_version_section where version_id = " + THE_FIRST})
	void whatWasPublishedDoesNotChange(String statement) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Neko', 'Drugi', 'neko-drugi@primer.rs',"
				+ " (select id from role where code = 'moderator'))").update();

		assertThatThrownBy(() -> db.sql(statement).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining("page_version_").hasMessageContaining("Owner, 23.12.2026");
	}

	@Test
	void aWithdrawalIsWrittenOnceAndForGood() {
		assertThat(db.sql(withdrawn("timestamptz '2027-03-11 12:00:00+01'", AN_ACCOUNT, "'Urednik Strana'")).update()).isOne();

		for (String again : List.of(withdrawn("null", "null", "null"),
				withdrawn("timestamptz '2027-03-12 12:00:00+01'", AN_ACCOUNT, "'Urednik Strana'"))) {
			db.sql("savepoint before_it").update();
			assertThatThrownBy(() -> db.sql(again).update()).hasMessageContaining("is kept as it was published");
			db.sql("rollback to savepoint before_it").update();
		}
	}

	@Test
	void theAccountIsForgottenAndTheNameStays() {
		db.sql(withdrawn("timestamptz '2027-03-11 12:00:00+01'", AN_ACCOUNT, "'Urednik Strana'")).update();
		db.sql(draft(THE_PAGE + ", " + THE_FIRST + ", '{}', now(), " + AN_ACCOUNT + ", 'Urednik Strana'")).update();

		assertThat(db.sql("delete from account where email = 'urednik-strana@primer.rs'").update()).isOne();

		assertThat(db.sql("select (published_by is null and withdrawn_by is null)::text || published_by_name || withdrawn_by_name"
				+ " from page_version where id = " + THE_SECOND).query(String.class).single())
				.isEqualTo("trueUrednik StranaUrednik Strana");
		assertThat(db.sql("select (saved_by is null)::text || saved_by_name from page_draft").query(String.class).single())
				.isEqualTo("trueUrednik Strana");
	}
}
