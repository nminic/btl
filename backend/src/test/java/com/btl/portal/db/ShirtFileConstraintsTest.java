package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V160: THE LAST EXCEL FILE OF THE SHIRTS OF A SEASON. Every constraint on the table has a row here that breaks it, and the
 * floor under that list is read out of the catalogue.
 */
class ShirtFileConstraintsTest extends DatabaseTest {

	/** Read by the floor of {@code ConstraintsTest}: the tables this class claims. */
	static final List<String> TABLES = List.of("shirt_file");

	private static final String WHOLE = "(2027, '{1,0,0,0,0,0,0}', '{0,0,0,0,0,0,1}', now(), null, 'Ana')";

	record Violation(String constraint, String row) {

		/** What the refusal names: the constraint, and the column where a value is missing. */
		String evidence() {
			return constraint.endsWith("_not_null")
					? "column \"" + constraint.replaceAll("^shirt_file_|_not_null$", "") + "\"" : constraint;
		}

		@Override
		public String toString() {
			return constraint + " " + row;
		}
	}

	static List<Violation> violations() {
		return Stream.concat(Stream.of(new Violation("shirt_file_pk", WHOLE + ", " + WHOLE)),
				Stream.of(
						Map.entry("shirt_file_taken_by_fk", List.of("null, 'Ana'", "-1, 'Ana'")),
						Map.entry("shirt_file_season_not_before_the_league", List.of("2027", "2026")),
						Map.entry("shirt_file_men_of_seven_sizes", List.of("'{1,0,0,0,0,0,0}'", "'{1,0,0,0,0,0}'")),
						Map.entry("shirt_file_men_of_seven_sizes", List.of("'{1,0,0,0,0,0,0}'", "'{1,0,0,0,0,0,null}'")),
						Map.entry("shirt_file_men_of_seven_sizes", List.of("'{1,0,0,0,0,0,0}'", "'{1,0,0,0,0,0,-1}'")),
						Map.entry("shirt_file_women_of_seven_sizes", List.of("'{0,0,0,0,0,0,1}'", "'{0,0,0,0,0,0,1,0}'")),
						Map.entry("shirt_file_women_of_seven_sizes", List.of("'{0,0,0,0,0,0,1}'", "'{null,0,0,0,0,0,1}'")),
						Map.entry("shirt_file_women_of_seven_sizes", List.of("'{0,0,0,0,0,0,1}'", "'{-1,0,0,0,0,0,1}'")),
						Map.entry("shirt_file_taken_by_name_not_blank", List.of("'Ana'", "'  '")),
						Map.entry("shirt_file_season_not_null", List.of("2027", "null")),
						Map.entry("shirt_file_men_not_null", List.of("'{1,0,0,0,0,0,0}'", "null")),
						Map.entry("shirt_file_women_not_null", List.of("'{0,0,0,0,0,0,1}'", "null")),
						Map.entry("shirt_file_taken_at_not_null", List.of("now()", "null")),
						Map.entry("shirt_file_taken_by_name_not_null", List.of("'Ana'", "null")))
						.map(one -> new Violation(one.getKey(), WHOLE.replace(one.getValue().getFirst(), one.getValue().getLast()))))
				.toList();
	}

	private int insert(String rows) {
		return db.sql("insert into shirt_file (season, men, women, taken_at, taken_by, taken_by_name) values " + rows).update();
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> insert(violation.row())).isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		List<String> declared = db.sql("select conname from pg_constraint where conrelid = 'shirt_file'::regclass")
				.query(String.class).list();

		assertThat(declared).isNotEmpty();
		assertThat(violations().stream().map(Violation::constraint).collect(Collectors.toSet()))
				.containsExactlyInAnyOrderElementsOf(declared);
	}

	/** The administrator who took it goes, and the name he took it under stays. */
	@Test
	void theFileOutlivesTheAccountThatTookIt() {
		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Excel', 'Preuzeo', 'excel@primer.rs', (select id from role where code = 'moderator'))").update();
		insert(WHOLE.replace("null, 'Ana'", "(select id from account where email = 'excel@primer.rs'), 'Excel Preuzeo'"));
		db.sql("delete from account where email = 'excel@primer.rs'").update();

		assertThat(db.sql("select coalesce(taken_by::text, 'niko') || ' ' || taken_by_name from shirt_file")
				.query(String.class).single()).isEqualTo("niko Excel Preuzeo");
	}
}
