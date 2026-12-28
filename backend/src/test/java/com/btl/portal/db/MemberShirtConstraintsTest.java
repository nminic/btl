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
 * V159: THE SHIRT OF A SEASON OF A MEMBER, ORDERED AND THEN GIVEN. Every constraint on the table has a row here that breaks
 * it, the floor under that list is read out of the catalogue, and what stays when the member or the administrator goes is
 * measured.
 */
class MemberShirtConstraintsTest extends DatabaseTest {

	/** Read by the floor of {@code ConstraintsTest}: the tables this class claims. */
	static final List<String> TABLES = List.of("member_shirt");

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String values) {
			return new Violation(constraint, constraint, INSERT + values);
		}

		static Violation missing(String column, String values) {
			return new Violation("member_shirt_" + column + "_not_null", "column \"" + column + "\"", INSERT + values);
		}

		@Override
		public String toString() {
			return constraint;
		}
	}

	private static final String INSERT = "insert into member_shirt (competitor_id, season, size, gender, ordered_at, ordered_by,"
			+ " ordered_by_name, given_at, given_by, given_by_name) values ";

	private static final String HE = "(select id from competitor where member_number = '009941')";

	private static final String THE_OTHER = "(select id from competitor where member_number = '009942')";

	private static final String WHO_WROTE = "(select id from account where email = 'majice@primer.rs')";

	/** Not given, the last three of a row. */
	private static final String NOT_GIVEN = ", null, null, null)";

	@BeforeEach
	void twoMembersAndWhoeverWritesItDown() {
		for (String number : List.of("009941", "009942")) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values (?, 'Majica', 'Probna', 'M', date '1990-01-01',"
							+ " (select id from place where rank = 1), 2027, '0000000000' || ?, '', false, 'none', 'Otac',"
							+ " 'Ulica 1', 'M', now())")
					.param(number).param(number).update();
		}

		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Majica', 'Beleznik', 'majice@primer.rs', (select id from role where code = 'moderator'))").update();
	}

	static List<Violation> violations() {
		String his = "(" + HE + ", 2027, 'M', 'M', now(), null, 'Ana'";

		return List.of(
				Violation.of("member_shirt_pk", his + NOT_GIVEN + ", (" + HE + ", 2027, 'L', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_competitor_fk", "(-1, 2027, 'M', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_ordered_by_fk", "(" + HE + ", 2027, 'M', 'M', now(), -1, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_given_by_fk", his + ", now(), -1, 'Ana')"),
				Violation.of("member_shirt_season_not_before_the_league",
						"(" + HE + ", 2026, 'M', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_size_known", "(" + HE + ", 2027, 'XXS', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_gender_known", "(" + HE + ", 2027, 'M', 'X', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.of("member_shirt_ordered_by_name_not_blank", "(" + HE + ", 2027, 'M', 'M', now(), null, '  '" + NOT_GIVEN),
				Violation.of("member_shirt_given_by_name_not_blank", his + ", now(), null, '  ')"),
				Violation.of("member_shirt_given_is_whole", his + ", now(), null, null)"),
				Violation.of("member_shirt_nobody_gave_what_was_not_given", his + ", null, " + WHO_WROTE + ", null)"),
				Violation.missing("competitor_id", "(null, 2027, 'M', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.missing("season", "(" + HE + ", null, 'M', 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.missing("size", "(" + HE + ", 2027, null, 'M', now(), null, 'Ana'" + NOT_GIVEN),
				Violation.missing("gender", "(" + HE + ", 2027, 'M', null, now(), null, 'Ana'" + NOT_GIVEN),
				Violation.missing("ordered_at", "(" + HE + ", 2027, 'M', 'M', null, null, 'Ana'" + NOT_GIVEN),
				Violation.missing("ordered_by_name", "(" + HE + ", 2027, 'M', 'M', now(), null, null" + NOT_GIVEN));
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
				.sql("select conname from pg_constraint where conrelid = 'member_shirt'::regclass union"
						+ " select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid = 'member_shirt'::regclass and idx.indisunique")
				.query(String.class)
				.list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(declared).isNotEmpty();
		assertThat(covered).containsExactlyInAnyOrderElementsOf(declared);
	}

	/** The other half of „whole”: a name with no day is refused by the same constraint. */
	@Test
	void aNameWithNoDayIsNotAGiving() {
		assertThatThrownBy(() -> db.sql(INSERT + "(" + HE + ", 2027, 'M', 'M', now(), null, 'Ana', null, null, 'Ana')").update())
				.isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("member_shirt_given_is_whole");
	}

	/** Every size a member can have can be ordered, so no member's shirt is refused by the table. */
	@ParameterizedTest
	@ValueSource(strings = {"XS", "S", "M", "L", "XL", "XXL", "XXXL"})
	void everySizeAMemberCanHaveCanBeOrdered(String size) {
		db.sql("update competitor set shirt_size = ? where member_number = '009941'").param(size).update();

		assertThat(db.sql("insert into member_shirt (competitor_id, season, size, gender, ordered_at, ordered_by_name)"
				+ " select id, 2027, shirt_size, gender, now(), 'Ana' from competitor where member_number = '009941'").update()).isOne();
	}

	@Test
	void itGoesWithTheMemberAndOnlyWithHim() {
		db.sql(INSERT + "(" + HE + ", 2027, 'M', 'M', now(), null, 'Ana'" + NOT_GIVEN + ", (" + HE
				+ ", 2028, 'L', 'M', now(), null, 'Ana', now(), null, 'Ana'), (" + THE_OTHER + ", 2027, 'S', 'M', now(), null, 'Ana'"
				+ NOT_GIVEN).update();

		db.sql("delete from competitor where member_number = '009941'").update();

		assertThat(db.sql("select size from member_shirt").query(String.class).list()).containsExactly("S");
	}

	@Test
	void theNamesStayWhenTheAccountThatWroteThemDownGoes() {
		db.sql(INSERT + "(" + HE + ", 2027, 'M', 'M', now(), " + WHO_WROTE + ", 'Majica Narucila', now(), " + WHO_WROTE
				+ ", 'Majica Predala')").update();

		db.sql("delete from account where email = 'majice@primer.rs'").update();

		assertThat(db.sql("select coalesce(ordered_by::text, 'niko') || ' ' || ordered_by_name || ' '"
				+ " || coalesce(given_by::text, 'niko') || ' ' || given_by_name from member_shirt")
				.query(String.class).list()).containsExactly("niko Majica Narucila niko Majica Predala");
	}
}
