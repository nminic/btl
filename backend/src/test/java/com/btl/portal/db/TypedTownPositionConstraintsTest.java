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

/** THE TABLE OF V153 and a row that breaks each of its constraints. */
class TypedTownPositionConstraintsTest extends DatabaseTest {

	static final List<String> TABLES = List.of("typed_town_position");

	private static final String SERBIA = "(select id from country where code = 'RS')";

	record Violation(String constraint, String sql) {

		String evidence() {
			return constraint.endsWith("_not_null")
					? "column \"" + constraint.replace("typed_town_position_", "").replace("_not_null", "") + "\"" : constraint;
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	private static String row(String country, String name, String latitude, String longitude) {
		return "insert into typed_town_position (country_id, name, latitude, longitude) values ("
				+ String.join(", ", country, name, latitude, longitude) + ")";
	}

	@BeforeEach
	void oneOfThemStands() {
		db.sql(row(SERBIA, "'Probna Planina'", "44", "20")).update();
	}

	static List<Violation> violations() {
		return List.of(
				new Violation("typed_town_position_pk",
						"insert into typed_town_position (id, country_id, name, latitude, longitude)"
								+ " select id, country_id, 'Druga Planina', 44, 20 from typed_town_position"
								+ " where name = 'Probna Planina'"),
				new Violation("typed_town_position_country_fk", row("-1", "'Druga Planina'", "44", "20")),
				new Violation("typed_town_position_country_name_unique", row(SERBIA, "'Probna Planina'", "45", "21")),
				new Violation("typed_town_position_name_not_blank", row(SERBIA, "'  '", "44", "20")),
				new Violation("typed_town_position_is_on_the_earth", row(SERBIA, "'Druga Planina'", "-90.0001", "20")),
				new Violation("typed_town_position_is_on_the_earth", row(SERBIA, "'Druga Planina'", "44", "180.0001")),
				new Violation("typed_town_position_id_not_null",
						"insert into typed_town_position (id, country_id, name, latitude, longitude) values (null, "
								+ SERBIA + ", 'Druga Planina', 44, 20)"),
				new Violation("typed_town_position_country_id_not_null", row("null", "'Druga Planina'", "44", "20")),
				new Violation("typed_town_position_name_not_null", row(SERBIA, "null", "44", "20")),
				new Violation("typed_town_position_latitude_not_null", row(SERBIA, "'Druga Planina'", "null", "20")),
				new Violation("typed_town_position_longitude_not_null", row(SERBIA, "'Druga Planina'", "44", "null")));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	@Test
	void theSameNameInAnotherCountryAndTheVeryCornerOfTheEarthGoIn() {
		assertThat(db.sql(row("(select id from country where code = 'HU')", "'Probna Planina'", "-90", "180")).update())
				.isOne();
		assertThat(db.sql(row(SERBIA, "'Druga Planina'", "90", "-180")).update()).isOne();
	}

	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
				+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(covered).isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}
}
