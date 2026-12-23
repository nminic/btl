package com.btl.portal.db;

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

/** EVERY CONSTRAINT OF {@code price_change} (V130) WITH THE ROW THAT BREAKS IT, and what one account's leaving does to it. */
class PriceChangeConstraintsTest extends DatabaseTest {

	static final List<String> TABLES = List.of("price_change");

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, "\"" + constraint + "\"", sql);
		}

		static Violation notNull(String column, String field) {
			return new Violation("price_change_" + column + "_not_null",
					"null value in column \"" + column + "\" of relation \"price_change\"", change(field, "null"));
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	private static final String GOOD = "{id:default}, {row:(select id from price_row where key = 'late')},"
			+ " {at:timestamptz '2027-09-01 10:00:00+00'}, {by:null}, {name:'Probni Probic'}, {labelBefore:'Pre'},"
			+ " {labelAfter:'Pre'}, {eurBefore:40}, {eurAfter:41}, {rsdBefore:4800}, {rsdAfter:4800}";

	/** A good change with the named fields changed, two arguments to a field. */
	private static String change(String... fields) {
		String values = GOOD;

		for (int i = 0; i < fields.length; i += 2) {
			assertThat(values).contains("{" + fields[i] + ":");
			values = values.replaceAll("\\{" + fields[i] + ":[^}]*}", "{" + fields[i] + ":" + fields[i + 1] + "}");
		}

		return "insert into price_change (id, price_row_id, changed_at, changed_by, changed_by_name, label_before,"
				+ " label_after, eur_before, eur_after, rsd_before, rsd_after) values ("
				+ values.replaceAll("\\{[A-Za-z]+:([^}]*)}", "$1") + ")";
	}

	static List<Violation> violations() {
		return List.of(
				Violation.of("price_change_pk", change("id", "-7") + "; " + change("id", "-7")),
				Violation.of("price_change_price_row_fk", change("row", "-1")),
				Violation.of("price_change_changed_by_fk", change("by", "-1")),
				Violation.of("price_change_changed_by_name_not_blank", change("name", "' '")),
				Violation.of("price_change_labels_not_blank", change("labelBefore", "' '")),
				Violation.of("price_change_labels_not_blank", change("labelAfter", "' '")),
				Violation.of("price_change_dinars_on_both_sides_or_on_neither", change("rsdBefore", "null")),
				Violation.of("price_change_dinars_on_both_sides_or_on_neither", change("rsdAfter", "null")),
				Violation.of("price_change_amounts_not_negative", change("eurBefore", "-1")),
				Violation.of("price_change_amounts_not_negative", change("eurAfter", "-1")),
				Violation.of("price_change_amounts_not_negative", change("rsdBefore", "-1")),
				Violation.of("price_change_amounts_not_negative", change("rsdAfter", "-1")),
				Violation.of("price_change_changes_something", change("eurAfter", "40")),
				Violation.of("price_change_changes_something",
						change("eurAfter", "40", "rsdBefore", "null", "rsdAfter", "null")),
				Violation.notNull("id", "id"), Violation.notNull("price_row_id", "row"),
				Violation.notNull("changed_at", "at"), Violation.notNull("changed_by_name", "name"),
				Violation.notNull("label_before", "labelBefore"), Violation.notNull("label_after", "labelAfter"),
				Violation.notNull("eur_before", "eurBefore"), Violation.notNull("eur_after", "eurAfter"));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		String[] statements = violation.sql().split("; ");

		for (int one = 0; one < statements.length - 1; one++) {
			db.sql(statements[one]).update();
		}

		assertThatThrownBy(() -> db.sql(statements[statements.length - 1]).update())
				.isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining(violation.evidence());
	}

	@Test
	void everyConstraintHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
				+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();

		assertThat(declared).isNotEmpty();
		assertThat(violations().stream().map(Violation::constraint).collect(Collectors.toSet()))
				.isEqualTo(Set.copyOf(declared));
	}

	/** One amount, the other one, the name alone, and the fee, which has no dinar side: each is a change by itself. */
	@ParameterizedTest
	@ValueSource(strings = {"eurAfter|41", "eurAfter|40|rsdAfter|4900", "eurAfter|40|labelAfter|'Posle'",
			"rsdBefore|null|rsdAfter|null", "eurAfter|0|rsdAfter|0"})
	void aChangeOfOnePartIsTaken(String fields) {
		assertThat(db.sql(change(fields.split("\\|"))).update()).isOne();
	}

	@Test
	void theAccountIsForgottenAndTheNameStays() {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Menjao', 'Cenu', 'menjao@primer.rs',"
				+ " (select id from role where code = 'moderator'))").update();
		db.sql(change("by", "(select id from account where email = 'menjao@primer.rs')", "name", "'Menjao Cenu'")).update();

		assertThat(db.sql("delete from account where email = 'menjao@primer.rs'").update()).isOne();
		assertThat(db.sql("select (changed_by is null)::text || ' ' || changed_by_name from price_change")
				.query(String.class).single()).isEqualTo("true Menjao Cenu");
	}
}
