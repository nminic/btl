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

/** THE TABLE OF V149 and a row that breaks each of its constraints. */
class ServerErrorConstraintsTest extends DatabaseTest {

	static final List<String> TABLES = List.of("server_error");

	private static final String A_MINUTE = "timestamptz '2031-05-05 10:00:00+00'";

	record Violation(String constraint, String sql) {

		String evidence() {
			return constraint.endsWith("_not_null")
					? "column \"" + constraint.replace("server_error_", "").replace("_not_null", "") + "\"" : constraint;
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	private static String row(String minute, String place, String kind, String times) {
		return "insert into server_error (minute, place, kind, times) values ("
				+ String.join(", ", minute, place, kind, times) + ")";
	}

	@BeforeEach
	void oneOfThemStands() {
		db.sql(row(A_MINUTE, "'PaymentApi.record'", "'PSQLException'", "2")).update();
	}

	static List<Violation> violations() {
		return List.of(
				new Violation("server_error_pk", row(A_MINUTE, "'PaymentApi.record'", "'PSQLException'", "1")),
				/* what an error says, and an address, are what neither column takes */
				new Violation("server_error_place_is_a_name", row(A_MINUTE, "'the payment of Ana'", "''", "1")),
				new Violation("server_error_place_is_a_name", row(A_MINUTE, "'ana@primer.rs'", "''", "1")),
				new Violation("server_error_place_is_a_name", row(A_MINUTE, "''", "''", "1")),
				new Violation("server_error_place_is_a_name", row(A_MINUTE, "repeat('a', 201)", "''", "1")),
				new Violation("server_error_kind_is_a_name", row(A_MINUTE, "'A'", "'no such row'", "1")),
				new Violation("server_error_kind_is_a_name", row(A_MINUTE, "'A'", "'ana@primer.rs'", "1")),
				new Violation("server_error_kind_is_a_name", row(A_MINUTE, "'A'", "repeat('a', 101)", "1")),
				new Violation("server_error_times_counted", row(A_MINUTE, "'A'", "''", "0")),
				new Violation("server_error_minute_not_null", row("null", "'A'", "''", "1")),
				new Violation("server_error_place_not_null", row(A_MINUTE, "null", "''", "1")),
				new Violation("server_error_kind_not_null", row(A_MINUTE, "'A'", "null", "1")),
				new Violation("server_error_times_not_null", row(A_MINUTE, "'A'", "''", "null")));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	@Test
	void aRowThatBreaksNothingGoesIn() {
		assertThat(db.sql(row(A_MINUTE, "'PaymentApi.record'", "''", "1")).update()).isOne();
		assertThat(db.sql(row(A_MINUTE, "'o.a.c.c.C.[Tomcat].[localhost].[/].[dispatcherServlet]'", "'A$B'", "7")).update())
				.isOne();
	}

	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
				+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(covered).isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}
}
