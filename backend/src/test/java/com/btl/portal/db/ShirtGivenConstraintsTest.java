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
 * V140: THE SHIRT OF A SEASON A MEMBER WAS GIVEN. Every constraint on the table has a row here that breaks it, the floor
 * under that list is read out of the catalogue, and what stays when the member or the administrator goes is measured.
 */
class ShirtGivenConstraintsTest extends DatabaseTest {

	/** Read by the floor of {@code ConstraintsTest}: the tables this class claims. */
	static final List<String> TABLES = List.of("shirt_given");

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String values) {
			return new Violation(constraint, constraint, INSERT + values);
		}

		static Violation missing(String column, String values) {
			return new Violation("shirt_given_" + column + "_not_null", "column \"" + column + "\"", INSERT + values);
		}

		@Override
		public String toString() {
			return constraint;
		}
	}

	private static final String INSERT =
			"insert into shirt_given (competitor_id, season, size, given_at, given_by, given_by_name) values ";

	private static final String HE = "(select id from competitor where member_number = '009941')";

	private static final String THE_OTHER = "(select id from competitor where member_number = '009942')";

	private static final String WHO_WROTE = "(select id from account where email = 'majice@primer.rs')";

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
		return List.of(
				Violation.of("shirt_given_pk", "(" + HE + ", 2027, 'M', now(), null, 'Ana'), (" + HE
						+ ", 2027, 'L', now(), null, 'Ana')"),
				Violation.of("shirt_given_competitor_fk", "(-1, 2027, 'M', now(), null, 'Ana')"),
				Violation.of("shirt_given_given_by_fk", "(" + HE + ", 2027, 'M', now(), -1, 'Ana')"),
				Violation.of("shirt_given_season_not_before_the_league", "(" + HE + ", 2026, 'M', now(), null, 'Ana')"),
				Violation.of("shirt_given_size_known", "(" + HE + ", 2027, 'XXS', now(), null, 'Ana')"),
				Violation.of("shirt_given_given_by_name_not_blank", "(" + HE + ", 2027, 'M', now(), null, '  ')"),
				Violation.missing("competitor_id", "(null, 2027, 'M', now(), null, 'Ana')"),
				Violation.missing("season", "(" + HE + ", null, 'M', now(), null, 'Ana')"),
				Violation.missing("size", "(" + HE + ", 2027, null, now(), null, 'Ana')"),
				Violation.missing("given_at", "(" + HE + ", 2027, 'M', null, null, 'Ana')"),
				Violation.missing("given_by_name", "(" + HE + ", 2027, 'M', now(), null, null)"));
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
				.sql("select conname from pg_constraint where conrelid = 'shirt_given'::regclass union"
						+ " select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid = 'shirt_given'::regclass and idx.indisunique")
				.query(String.class)
				.list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(declared).isNotEmpty();
		assertThat(covered).containsExactlyInAnyOrderElementsOf(declared);
	}

	/** Every size a member can have can be given, so no member's shirt is refused by the table. */
	@ParameterizedTest
	@ValueSource(strings = {"XS", "S", "M", "L", "XL", "XXL", "XXXL"})
	void everySizeAMemberCanHaveCanBeGiven(String size) {
		db.sql("update competitor set shirt_size = ? where member_number = '009941'").param(size).update();

		assertThat(db.sql("insert into shirt_given (competitor_id, season, size, given_at, given_by_name)"
				+ " select id, 2027, shirt_size, now(), 'Ana' from competitor where member_number = '009941'").update()).isOne();
	}

	@Test
	void itGoesWithTheMemberAndOnlyWithHim() {
		db.sql(INSERT + "(" + HE + ", 2027, 'M', now(), null, 'Ana'), (" + HE + ", 2028, 'L', now(), null, 'Ana'), ("
				+ THE_OTHER + ", 2027, 'S', now(), null, 'Ana')").update();

		db.sql("delete from competitor where member_number = '009941'").update();

		assertThat(db.sql("select size from shirt_given").query(String.class).list()).containsExactly("S");
	}

	@Test
	void theNameStaysWhenTheAccountThatWroteItDownGoes() {
		db.sql(INSERT + "(" + HE + ", 2027, 'M', now(), " + WHO_WROTE + ", 'Majica Beleznik')").update();

		db.sql("delete from account where email = 'majice@primer.rs'").update();

		assertThat(db.sql("select coalesce(given_by::text, 'niko') || ' ' || given_by_name from shirt_given")
				.query(String.class).list()).containsExactly("niko Majica Beleznik");
	}
}
