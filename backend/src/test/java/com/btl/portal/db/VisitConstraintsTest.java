package com.btl.portal.db;

import com.btl.portal.domain.visits.VisitSource;
import com.btl.portal.domain.visits.VisitedPage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** THE SIX TABLES OF V145: one row of each that stands, and the same row with one thing in it changed for each constraint. */
class VisitConstraintsTest extends DatabaseTest {

	record Violation(String constraint, String evidence, String sql) {

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	private static final String A_DAY = "date '2027-05-05'";

	/** A row of each table that breaks nothing. */
	private static final Map<String, Map<String, String>> ROWS = Map.of(
			"visit_day", row("day", A_DAY, "source", "'direct'", "first_page", "'home'", "signed_in", "false", "on_phone",
					"true", "visits", "1", "went_on", "1", "opened_registration", "0"),
			"visit_page_day", row("day", A_DAY, "page", "'home'", "signed_in", "false", "opened", "0", "went_on", "1"),
			"visit_hour", row("day", A_DAY, "hour", "23", "visits", "1"),
			"visit_registration_day", row("day", A_DAY, "source", "'unknown'", "registrations", "1"),
			"visit_post_day", row("day", A_DAY, "post", "'270505b'", "visits", "0", "registrations", "1"),
			"visit_post_name", row("post", "'270505'", "name", "'Nove medalje'"));

	static final List<String> TABLES = ROWS.keySet().stream().sorted().toList();

	private static Map<String, String> row(String... said) {
		Map<String, String> row = new LinkedHashMap<>();

		for (int at = 0; at < said.length; at += 2) {
			row.put(said[at], said[at + 1]);
		}

		return row;
	}

	private static String written(String table, String... changed) {
		Map<String, String> row = new LinkedHashMap<>(ROWS.get(table));

		row.putAll(row(changed));

		return "insert into " + table + " (" + String.join(", ", row.keySet()) + ") values ("
				+ String.join(", ", row.values()) + ")";
	}

	private static Violation breaks(String table, String rule, String... changed) {
		return new Violation(table + "_" + rule, table + "_" + rule, written(table, changed));
	}

	static List<Violation> violations() {
		List<Violation> all = new ArrayList<>(List.of(
				breaks("visit_day", "source_known", "source", "'unknown'"),
				breaks("visit_day", "source_known", "source", "'https://www.google.com/'"),
				breaks("visit_day", "first_page_shape", "first_page", "'/sr/takmicar/000027'"),
				breaks("visit_day", "counts_not_negative", "visits", "-1"),
				breaks("visit_day", "counts_not_negative", "went_on", "-1"),
				breaks("visit_day", "counts_not_negative", "opened_registration", "-1"),
				breaks("visit_page_day", "page_shape", "page", "'takmicar000027'"),
				breaks("visit_page_day", "counts_not_negative", "opened", "-1"),
				breaks("visit_page_day", "counts_not_negative", "went_on", "-1"),
				breaks("visit_hour", "of_a_day", "hour", "24"),
				breaks("visit_hour", "of_a_day", "hour", "-1"),
				breaks("visit_hour", "visits_not_negative", "visits", "-1"),
				breaks("visit_registration_day", "source_known", "source", "'mail'"),
				breaks("visit_registration_day", "registrations_not_negative", "registrations", "-1"),
				breaks("visit_post_day", "post_shape", "post", "'medalje'"),
				breaks("visit_post_day", "post_shape", "post", "'270505bb'"),
				breaks("visit_post_day", "counts_not_negative", "visits", "-1"),
				breaks("visit_post_day", "counts_not_negative", "registrations", "-1"),
				breaks("visit_post_name", "post_shape", "post", "'medalje'"),
				breaks("visit_post_name", "name_said", "name", "''"),
				breaks("visit_post_name", "name_said", "name", "' Medalje'"),
				breaks("visit_post_name", "name_said", "name", "repeat('a', 81)")));

		for (String table : TABLES) {
			for (String column : ROWS.get(table).keySet()) {
				all.add(new Violation(table + "_" + column + "_not_null", "column \"" + column + "\"",
						written(table, column, "null")));
			}

			/* The very row that stands, sent once more. */
			all.add(breaks(table, "pk"));
		}

		return all;
	}

	@BeforeEach
	void aRowOfEachStandsAndSoBreaksNothing() {
		for (String table : TABLES) {
			assertThat(db.sql(written(table)).update()).as(table).isOne();
		}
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
	void everyConstraintOnTheSixTablesHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
				+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(covered).isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}

	/** Every word the server may write goes in, and every other part of a key makes another row. */
	@Test
	void everyWordTheServerKnowsMayBeWritten() {
		for (VisitSource source : VisitSource.values()) {
			db.sql(written("visit_day", "source", "'" + source.code() + "'", "first_page", "'terms'")).update();
			db.sql(written("visit_registration_day", "source", "'" + source.code() + "'")).update();
		}

		for (VisitedPage page : VisitedPage.values()) {
			db.sql(written("visit_page_day", "page", "'" + page.code() + "'", "day", "date '2027-05-06'")).update();
		}

		for (String another : List.of("signed_in = true", "on_phone = false")) {
			String[] said = another.split(" = ");
			assertThat(db.sql(written("visit_day", said[0], said[1])).update()).as(another).isOne();
		}

		assertThat(db.sql(written("visit_page_day", "signed_in", "true")).update()).isOne();
		assertThat(db.sql(written("visit_post_name", "post", "'270506'", "name", "repeat('a', 80)")).update()).isOne();
	}
}
