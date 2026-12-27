package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V146: THE NOTES THE ADMINISTRATION KEEPS ABOUT A MEMBER. Every constraint on the table has a row here that breaks it, the
 * floor under that list is read out of the catalogue, and what stays when the member or an administrator goes is measured.
 */
class CompetitorNoteConstraintsTest extends DatabaseTest {

	/** Read by the floor of {@code ConstraintsTest}: the tables this class claims. */
	static final List<String> TABLES = List.of("competitor_note");

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String values) {
			return new Violation(constraint, constraint, INSERT + values);
		}

		static Violation missing(String column, String values) {
			return new Violation("competitor_note_" + column + "_not_null", "column \"" + column + "\"", INSERT + values);
		}

		@Override
		public String toString() {
			return constraint;
		}
	}

	private static final String INSERT = "insert into competitor_note (id, competitor_id, body, revision, written_at, written_by,"
			+ " written_by_name, edited_at, edited_by, edited_by_name) values ";

	private static final String HE = "(select id from competitor where member_number = '009961')";

	private static final String THE_OTHER = "(select id from competitor where member_number = '009962')";

	private static final String WHO_WROTE = "(select id from account where email = 'pisac-beleske@primer.rs')";

	private static final String WHO_CHANGED = "(select id from account where email = 'menjac-beleske@primer.rs')";

	@BeforeEach
	void twoMembersAndTwoAdministrators() {
		for (String number : List.of("009961", "009962")) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values (?, 'Beleska', 'Probna', 'M', date '1990-01-01',"
							+ " (select id from place where rank = 1), 2027, '0000000000' || ?, '', false, 'none', 'Otac',"
							+ " 'Ulica 1', 'M', now())")
					.param(number).param(number).update();
		}

		db.sql("insert into account (first_name, last_name, email, role_id) values"
				+ " ('Pisac', 'Probni', 'pisac-beleske@primer.rs', (select id from role where code = 'superadmin')),"
				+ " ('Menjac', 'Probni', 'menjac-beleske@primer.rs', (select id from role where code = 'superadmin'))").update();
	}

	static List<Violation> violations() {
		String asWritten = ", null, null, null)";

		return List.of(
				Violation.of("competitor_note_pk", "(-7, " + HE + ", 'a', 1, now(), null, 'Ana'" + asWritten + ", (-7, " + HE
						+ ", 'b', 1, now(), null, 'Ana'" + asWritten),
				Violation.of("competitor_note_competitor_fk", "(-7, -1, 'a', 1, now(), null, 'Ana'" + asWritten),
				Violation.of("competitor_note_written_by_fk", "(-7, " + HE + ", 'a', 1, now(), -1, 'Ana'" + asWritten),
				Violation.of("competitor_note_edited_by_fk", "(-7, " + HE + ", 'a', 2, now(), null, 'Ana', now(), -1, 'Iva')"),
				Violation.of("competitor_note_body_shape", "(-7, " + HE + ", '  ', 1, now(), null, 'Ana'" + asWritten),
				Violation.of("competitor_note_body_shape", "(-7, " + HE + ", repeat('š', 501), 1, now(), null, 'Ana'" + asWritten),
				Violation.of("competitor_note_revision_from_one", "(-7, " + HE + ", 'a', 0, now(), null, 'Ana'" + asWritten),
				Violation.of("competitor_note_written_by_name_not_blank", "(-7, " + HE + ", 'a', 1, now(), null, ' '" + asWritten),
				Violation.of("competitor_note_edited_by_name_not_blank", "(-7, " + HE + ", 'a', 2, now(), null, 'Ana', now(), null, ' ')"),
				Violation.of("competitor_note_edited_together", "(-7, " + HE + ", 'a', 2, now(), null, 'Ana', now(), null, null)"),
				Violation.of("competitor_note_edited_together", "(-7, " + HE + ", 'a', 2, now(), null, 'Ana', null, null, 'Iva')"),
				Violation.of("competitor_note_edited_together", "(-7, " + HE + ", 'a', 2, now(), null, 'Ana', null, " + WHO_CHANGED
						+ ", null)"),
				Violation.missing("id", "(null, " + HE + ", 'a', 1, now(), null, 'Ana'" + asWritten),
				Violation.missing("competitor_id", "(-7, null, 'a', 1, now(), null, 'Ana'" + asWritten),
				Violation.missing("body", "(-7, " + HE + ", null, 1, now(), null, 'Ana'" + asWritten),
				Violation.missing("revision", "(-7, " + HE + ", 'a', null, now(), null, 'Ana'" + asWritten),
				Violation.missing("written_at", "(-7, " + HE + ", 'a', 1, null, null, 'Ana'" + asWritten),
				Violation.missing("written_by_name", "(-7, " + HE + ", 'a', 1, now(), null, null" + asWritten));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		List<String> declared = db
				.sql("select conname from pg_constraint where conrelid = 'competitor_note'::regclass union"
						+ " select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid = 'competitor_note'::regclass and idx.indisunique")
				.query(String.class)
				.list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(declared).isNotEmpty();
		assertThat(covered).containsExactlyInAnyOrderElementsOf(declared);
	}

	/** The longest there may be, in letters that are two bytes each, so the length is of characters and not of bytes. */
	@Test
	void fiveHundredCharactersFit() {
		assertThat(db.sql(INSERT + "(-7, " + HE + ", repeat('š', 500), 1, now(), null, 'Ana', null, null, null)").update()).isOne();
	}

	@Test
	void itGoesWithTheMemberAndOnlyWithHim() {
		db.sql(INSERT + "(-7, " + HE + ", 'prva', 1, now(), null, 'Ana', null, null, null),"
				+ " (-8, " + HE + ", 'druga', 1, now(), null, 'Ana', null, null, null),"
				+ " (-9, " + THE_OTHER + ", 'tudja', 1, now(), null, 'Ana', null, null, null)").update();

		db.sql("delete from competitor where member_number = '009961'").update();

		assertThat(db.sql("select body from competitor_note").query(String.class).list()).containsExactly("tudja");
	}

	/** Each of the two accounts goes by itself, so a name cannot be kept because the other one's is. */
	@Test
	void theNamesStayWhenTheAccountsGo() {
		db.sql(INSERT + "(-7, " + HE + ", 'a', 2, now(), " + WHO_WROTE + ", 'Pisac Probni', now(), " + WHO_CHANGED
				+ ", 'Menjac Probni')").update();

		db.sql("delete from account where email = 'menjac-beleske@primer.rs'").update();
		assertThat(trail()).isEqualTo("ima Pisac Probni niko Menjac Probni");

		db.sql("delete from account where email = 'pisac-beleske@primer.rs'").update();
		assertThat(trail()).isEqualTo("niko Pisac Probni niko Menjac Probni");
	}

	private String trail() {
		return db.sql("select case when written_by is null then 'niko' else 'ima' end || ' ' || written_by_name || ' '"
				+ " || case when edited_by is null then 'niko' else 'ima' end || ' ' || edited_by_name from competitor_note")
				.query(String.class).single();
	}
}
