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
 * V74 AND V127: A BANK STATEMENT THE ADMINISTRATION TOOK, EACH PAYMENT IT SAID ARRIVED, AND EACH MAN A LINE WAS
 * UNBOUND FROM. Every constraint on the three tables has a row here that breaks it, the floor under that list is
 * read out of the catalogue, and the rows a statement really writes go in.
 */
class BankStatementConstraintsTest extends DatabaseTest {

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, constraint, sql);
		}

		static Violation notNull(String constraint, String column, String sql) {
			return new Violation(constraint, "column \"" + column + "\"", sql);
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	static final List<String> TABLES = List.of("bank_statement", "bank_statement_line", "bank_statement_line_man_gone",
			"bank_statement_line_unbound");

	private static final String THE_MODERATOR = "(select id from account where email = 'izvod@primer.rs')";

	private static final String THE_STATEMENT = "(select id from bank_statement where number = 1)";

	private static final String A_PAYMENT = "(select id from payment order by id limit 1)";

	private static final String STATEMENT_COLUMNS = "account, number, dated, loaded_at, loaded_by, loaded_by_name";

	private static final String A_GOOD_STATEMENT = "'105-0000000003284-71', 2, date '2026-10-24',"
			+ " timestamptz '2026-10-25 09:00:00+00', " + THE_MODERATOR + ", 'Blagajnik Probni'";

	private static final String LINE_COLUMNS = "statement_id, position, order_number, payer, payer_account,"
			+ " amount, payment_code, purpose, reference, season, payment_id";

	private static String statement(String values) {
		return "insert into bank_statement (" + STATEMENT_COLUMNS + ") values (" + values + ")";
	}

	private static String statementWithId(String id, String values) {
		return "insert into bank_statement (id, " + STATEMENT_COLUMNS + ") values (" + id + ", " + values + ")";
	}

	private static String line(String values) {
		return "insert into bank_statement_line (" + LINE_COLUMNS + ") values (" + values + ")";
	}

	/** A line set aside, the three columns of „Nije članarina" given. */
	private static String setAside(String payment, String at, String by, String name) {
		return "insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose,"
				+ " season, payment_id, set_aside_at, set_aside_by, set_aside_by_name) values ("
				+ THE_STATEMENT + ", 5, 'E', 'P', 1.00, '', 2028, " + payment + ", " + at + ", " + by + ", "
				+ name + ")";
	}

	/** A line credited to a balance with who and when given, beside a payment or a setting aside or neither (V127). */
	private static String credited(String at, String by, String name, String payment, String setAsideAt) {
		return "insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose,"
				+ " season, payment_id, credited_at, credited_by, credited_by_name, set_aside_at, set_aside_by_name)"
				+ " values (" + THE_STATEMENT + ", 6, 'F', 'P', 1.00, '', 2028, " + payment + ", " + at + ", " + by
				+ ", " + name + ", " + setAsideAt + ", " + (setAsideAt.equals("null") ? "null" : "'Blagajnik Probni'")
				+ ")";
	}

	/** A man the first line was unbound from (V127). */
	private static String unbound(String line, String competitor, String at, String by, String name) {
		return "insert into bank_statement_line_unbound (line_id, competitor_id, unbound_at, unbound_by,"
				+ " unbound_by_name) values (" + line + ", " + competitor + ", " + at + ", " + by + ", " + name + ")";
	}

	/** The same row with its key given, which is what the primary key is measured over. */
	private static String unboundWithId(String id, String line, String competitor) {
		return "insert into bank_statement_line_unbound (id, line_id, competitor_id, unbound_at, unbound_by_name)"
				+ " values (" + id + ", " + line + ", " + competitor + ", now(), 'Blagajnik Probni')";
	}

	/** A line whose man went, and when (V127): the line and the moment, and no key to either. */
	private static String manGone(String id, String line, String at) {
		return "insert into bank_statement_line_man_gone (id, line_id, gone_at) values (" + id + ", " + line + ", "
				+ at + ")";
	}

	private static final String THE_LINE = "(select id from bank_statement_line where order_number = 'A')";

	private static final String THE_MEMBER = "(select id from competitor where member_number = '007000')";



	private static String lineWithId(String id, String values) {
		return "insert into bank_statement_line (id, " + LINE_COLUMNS + ") values (" + id + ", " + values + ")";
	}

	/** A line that breaks nothing, with its position and its order number free to be set. */
	private static String aLine(int position, String order) {
		return THE_STATEMENT + ", " + position + ", '" + order + "', 'PROBNI PLATILAC', '200-0000000000001-11',"
				+ " 4200.00, '289', 'Članarina', null, 2028, null";
	}

	static List<Violation> violations() {
		return List.of(
				Violation.notNull("bank_statement_id_not_null", "id", statementWithId("null", A_GOOD_STATEMENT)),
				Violation.of("bank_statement_pk", statementWithId(THE_STATEMENT, A_GOOD_STATEMENT)),
				Violation.notNull("bank_statement_account_not_null", "account",
						statement("null, 2, date '2026-10-24', now(), null, 'Blagajnik Probni'")),
				Violation.of("bank_statement_account_shape",
						statement("'105-3284-71', 2, date '2026-10-24', now(), null, 'Blagajnik Probni'")),
				Violation.notNull("bank_statement_number_not_null", "number",
						statement("'105-0000000003284-71', null, date '2026-10-24', now(), null, 'Blagajnik Probni'")),
				Violation.of("bank_statement_number_positive",
						statement("'105-0000000003284-71', 0, date '2026-10-24', now(), null, 'Blagajnik Probni'")),
				Violation.notNull("bank_statement_dated_not_null", "dated",
						statement("'105-0000000003284-71', 2, null, now(), null, 'Blagajnik Probni'")),
				Violation.notNull("bank_statement_loaded_at_not_null", "loaded_at",
						statement("'105-0000000003284-71', 2, date '2026-10-24', null, null, 'Blagajnik Probni'")),
				Violation.of("bank_statement_loaded_by_fk",
						statement("'105-0000000003284-71', 2, date '2026-10-24', now(), 999999, 'Blagajnik Probni'")),
				Violation.notNull("bank_statement_loaded_by_name_not_null", "loaded_by_name",
						statement("'105-0000000003284-71', 2, date '2026-10-24', now(), null, null")),
				Violation.of("bank_statement_loaded_by_name_not_blank",
						statement("'105-0000000003284-71', 2, date '2026-10-24', now(), null, '  '")),
				/* THE SAME STATEMENT TWICE: its account, its number and its day. */
				Violation.of("bank_statement_one_of_a_kind",
						statement("'105-0000000003284-71', 1, date '2026-10-23', now(), null, 'Blagajnik Probni'")),

				Violation.notNull("bank_statement_line_id_not_null", "id", lineWithId("null", aLine(2, "B"))),
				Violation.of("bank_statement_line_pk",
						lineWithId("(select id from bank_statement_line limit 1)", aLine(2, "B"))),
				Violation.notNull("bank_statement_line_statement_id_not_null", "statement_id",
						line(aLine(2, "B").replaceFirst("^\\(select id from bank_statement where number = 1\\)", "null"))),
				Violation.of("bank_statement_line_statement_fk",
						line(aLine(2, "B").replaceFirst("^\\(select id from bank_statement where number = 1\\)", "999999"))),
				Violation.notNull("bank_statement_line_position_not_null", "position",
						line(THE_STATEMENT + ", null, 'B', 'P', null, 1.00, null, '', null, 2028, null")),
				Violation.of("bank_statement_line_position_positive",
						line(THE_STATEMENT + ", 0, 'B', 'P', null, 1.00, null, '', null, 2028, null")),
				Violation.notNull("bank_statement_line_order_number_not_null", "order_number",
						line(THE_STATEMENT + ", 2, null, 'P', null, 1.00, null, '', null, 2028, null")),
				Violation.of("bank_statement_line_order_not_blank",
						line(THE_STATEMENT + ", 2, ' ', 'P', null, 1.00, null, '', null, 2028, null")),
				Violation.notNull("bank_statement_line_payer_not_null", "payer",
						line(THE_STATEMENT + ", 2, 'B', null, null, 1.00, null, '', null, 2028, null")),
				Violation.notNull("bank_statement_line_amount_not_null", "amount",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, null, null, '', null, 2028, null")),
				Violation.of("bank_statement_line_amount_positive",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, 0.00, null, '', null, 2028, null")),
				Violation.notNull("bank_statement_line_purpose_not_null", "purpose",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, 1.00, null, null, null, 2028, null")),
				Violation.notNull("bank_statement_line_season_not_null", "season",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, 1.00, null, '', null, null, null")),
				Violation.of("bank_statement_line_season_not_before_the_league",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, 1.00, null, '', null, 2026, null")),
				Violation.of("bank_statement_line_payment_fk",
						line(THE_STATEMENT + ", 2, 'B', 'P', null, 1.00, null, '', null, 2028, 999999")),
				/* ONE PAYMENT OF THE BANK ONCE, on whatever statement it is printed. */
				Violation.of("bank_statement_line_one_order_once",
						line("(select id from bank_statement where number = 7), 1, 'A', 'P', null, 1.00, null, '',"
								+ " null, 2028, null")),
				Violation.of("bank_statement_line_one_position_once", line(aLine(1, "C"))),

				/* SET ASIDE: by an account that exists, with who and when together, with a name that says
				   something, and never over a booked line. */
				Violation.of("bank_statement_line_set_aside_by_fk",
						setAside("null", "now()", "999999", "'Blagajnik Probni'")),
				Violation.of("bank_statement_line_set_aside_says_who",
						setAside("null", "now()", THE_MODERATOR, "null")),
				Violation.of("bank_statement_line_set_aside_says_who",
						setAside("null", "null", THE_MODERATOR, "'Blagajnik Probni'")),
				Violation.of("bank_statement_line_set_aside_by_name_not_blank",
						setAside("null", "now()", THE_MODERATOR, "'  '")),
				Violation.of("bank_statement_line_set_aside_is_not_booked",
						setAside(A_PAYMENT, "now()", THE_MODERATOR, "'Blagajnik Probni'")),

				/* CREDITED (V127): by an account that exists, with who and when together, with a name that says
				   something, and never beside a payment or a setting aside. */
				Violation.of("bank_statement_line_credited_by_fk",
						credited("now()", "999999", "'Blagajnik Probni'", "null", "null")),
				Violation.of("bank_statement_line_credited_says_who",
						credited("now()", THE_MODERATOR, "null", "null", "null")),
				Violation.of("bank_statement_line_credited_says_who",
						credited("null", THE_MODERATOR, "'Blagajnik Probni'", "null", "null")),
				Violation.of("bank_statement_line_credited_by_name_not_blank",
						credited("now()", THE_MODERATOR, "'  '", "null", "null")),
				Violation.of("bank_statement_line_credited_is_neither_booked_nor_set_aside",
						credited("now()", THE_MODERATOR, "'Blagajnik Probni'", A_PAYMENT, "null")),
				Violation.of("bank_statement_line_credited_is_neither_booked_nor_set_aside",
						credited("now()", THE_MODERATOR, "'Blagajnik Probni'", "null", "now()")),

				/* UNBOUND (V127): a line and a man that exist, once each, with who and when. */
				Violation.notNull("bank_statement_line_unbound_line_id_not_null", "line_id",
						unbound("null", THE_MEMBER, "now()", "null", "'Blagajnik Probni'")),
				Violation.notNull("bank_statement_line_unbound_id_not_null", "id",
						unboundWithId("null", THE_LINE, THE_MEMBER)),
				Violation.notNull("bank_statement_line_unbound_unbound_at_not_null", "unbound_at",
						unbound(THE_LINE, THE_MEMBER, "null", "null", "'Blagajnik Probni'")),
				Violation.notNull("bank_statement_line_unbound_unbound_by_name_not_null", "unbound_by_name",
						unbound(THE_LINE, THE_MEMBER, "now()", "null", "null")),
				Violation.of("bank_statement_line_unbound_by_name_not_blank",
						unbound(THE_LINE, THE_MEMBER, "now()", "null", "'  '")),
				Violation.of("bank_statement_line_unbound_line_fk",
						unbound("999999", THE_MEMBER, "now()", "null", "'Blagajnik Probni'")),
				Violation.of("bank_statement_line_unbound_competitor_fk",
						unbound(THE_LINE, "999999", "now()", "null", "'Blagajnik Probni'")),
				Violation.of("bank_statement_line_unbound_by_fk",
						unbound("(select id from bank_statement_line where order_number = 'Z')", THE_MEMBER, "now()",
								"999999", "'Blagajnik Probni'")),
				Violation.of("bank_statement_line_unbound_pk",
						unboundWithId("(select id from bank_statement_line_unbound limit 1)", THE_LINE, "null")),
				/* A LINE WHOSE MAN WENT (V127): the line and the moment, both given, and the key its own. */
				Violation.notNull("bank_statement_line_man_gone_id_not_null", "id", manGone("null", THE_LINE, "now()")),
				Violation.notNull("bank_statement_line_man_gone_line_id_not_null", "line_id",
						manGone("default", "null", "now()")),
				Violation.notNull("bank_statement_line_man_gone_gone_at_not_null", "gone_at",
						manGone("default", THE_LINE, "null")),
				Violation.of("bank_statement_line_man_gone_pk",
						manGone("(select id from bank_statement_line_man_gone limit 1)", THE_LINE, "now()")),
				/* ONE ROW A LINE AND A MAN WHO STANDS; the rows of men who went (key empty) are not counted. */
				Violation.of("bank_statement_line_unbound_one_man_once",
						unbound(THE_LINE, THE_MEMBER, "now()", "null", "'Blagajnik Drugi'")));
	}

	@BeforeEach
	void aModeratorAStatementWithOneLineAndAPayment() {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Blagajnik',"
				+ " 'Probni', 'izvod@primer.rs', (select id from role where code = 'moderator'))").update();
		db.sql(statement("'105-0000000003284-71', 1, date '2026-10-23', now(), " + THE_MODERATOR
				+ ", 'Blagajnik Probni'")).update();
		db.sql(statement("'105-0000000003284-71', 7, date '2026-10-30', now(), null, 'Blagajnik Probni'")).update();
		db.sql(line(aLine(1, "A"))).update();

		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
				+ " first_season, referral_code, bio, profile_hidden, birthday_shown,"
				+ " father_name, address, shirt_size, health_statement_at) values ('007000', 'Probni', 'Clan',"
				+ " 'M', date '1990-05-15', (select id from place where rank = 1), 2027,"
				+ " '00112233445566e1', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
				+ " timestamptz '2026-09-01 10:00:00+00')").update();
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state,"
				+ " recorded_at, recorded_by_name, received) values ((select id from competitor where member_number"
				+ " = '007000'), 2028, (select id from price_row order by id limit 1), 38.00, 'EUR', 3.00, 'paypal',"
				+ " 'recorded', now(), 'Blagajnik Probni', 38.00)").update();

		/* A SECOND LINE, and the man the first line was unbound from (V127). */
		db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose, season)"
				+ " values (" + THE_STATEMENT + ", 9, 'Z', 'P', 10.00, '', 2028)").update();
		db.sql(unbound(THE_LINE, THE_MEMBER, "now()", THE_MODERATOR, "'Blagajnik Probni'")).update();
		db.sql(manGone("default", THE_LINE, "now()")).update();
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
	void everyConstraintOnTheseTablesHasARowThatBreaksIt() {
		String literals = TABLES.stream().map(name -> "'" + name + "'").collect(Collectors.joining(", "));
		String relations = " = any (array[" + literals + "]::regclass[])";

		List<String> declared = db
				.sql("select con.conname from pg_constraint con where con.conrelid" + relations
						+ " union all "
						+ "select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid" + relations + " and idx.indisunique"
						+ " and not exists (select 1 from pg_constraint own where own.conindid = idx.indexrelid)")
				.query(String.class)
				.list();

		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(declared).isNotEmpty();
		assertThat(covered)
				.as("every constraint on %s needs a row above that breaks it", TABLES)
				.containsExactlyInAnyOrderElementsOf(declared);
	}

	static List<String> legitimateRows() {
		return List.of(
				/* A line a person confirmed: the payment named. */
				line(THE_STATEMENT + ", 2, 'B', 'P', null, 38.00, null, '', '2028007000', 2028, " + A_PAYMENT),
				/* A line that waits. */
				line(THE_STATEMENT + ", 3, 'C', 'P', null, 38.00, null, '', null, 2028, null"),
				/* Every field the statement may leave out, left out. */
				line(THE_STATEMENT + ", 4, 'D', 'P', null, 0.01, null, '', null, 2027, null"),
				/* Set aside as no membership fee, and by an account already gone. */
				setAside("null", "now()", THE_MODERATOR, "'Blagajnik Probni'"),
				setAside("null", "now()", "null", "'Blagajnik Probni'"),
				/* Credited to a balance, and by an account already gone (V127). */
				credited("now()", THE_MODERATOR, "'Blagajnik Probni'", "null", "null"),
				credited("now()", "null", "'Blagajnik Probni'", "null", "null"),
				/* The first line unbound from a second man, by an account already gone. */
				unbound(THE_LINE, "(select id from competitor where member_number = '007001')", "now()", "null",
						"'Blagajnik Probni'"),
				/* The first line unbound from a man since deleted: his key is empty and the row stays (N3). */
				unbound(THE_LINE, "null", "now()", "null", "'Blagajnik Probni'"),
				/* The first line, whose man went, and again for a second man who went (V127). */
				manGone("default", THE_LINE, "now()"),
				/* The statement of another day with the same number, which a new year starts again. */
				statement("'105-0000000003284-71', 1, date '2027-01-05', now(), null, 'Blagajnik Probni'"));
	}

	@ParameterizedTest
	@MethodSource("legitimateRows")
	void aLegitimateRowIsAccepted(String insert) {
		/* A SECOND MAN, whom one of the rows above names and the setup does not hold. */
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
				+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
				+ " health_statement_at) values ('007001', 'Drugi', 'Clan', 'M', date '1990-05-15', (select id from"
				+ " place where rank = 1), 2027, '00112233445566e2', '', false, 'none', 'Otac', 'Ulica 1', 'M', now())")
				.update();
		assertThat(db.sql(insert).update()).isOne();
	}

	/** A line of a statement goes, and the men it was unbound from go with it (V127). */
	@Test
	void anUnbindingGoesWithItsLine() {
		db.sql("delete from bank_statement_line where order_number = 'A'").update();

		assertThat(db.sql("select count(*) from bank_statement_line_unbound").query(Long.class).single()).isZero();
	}

	/**
	 * BUT NOT WITH ITS MAN: who unbound a line from him and when is a fact about the line and the person who decided,
	 * and it outlives him as the name of an account does (review of PR 943, N3, 21.12.2026). His key empties, the line
	 * and the row stay with the person and the day.
	 */
	@Test
	void anUnbindingOutlivesItsMan() {
		db.sql("delete from competitor where member_number = '007000'").update();

		assertThat(db.sql("select count(*) from bank_statement_line_unbound where competitor_id is null"
				+ " and unbound_by_name = 'Blagajnik Probni' and unbound_by is not null and unbound_at is not null")
				.query(Long.class).single()).isOne();
		assertThat(db.sql("select count(*) from bank_statement_line_unbound").query(Long.class).single()).isOne();
		assertThat(db.sql("select count(*) from bank_statement_line where order_number = 'A'").query(Long.class)
				.single()).isOne();
	}

	/** The file itself is kept nowhere: no column of either table holds bytes. */
	@Test
	void noColumnHoldsTheFile() {
		assertThat(db.sql("select count(*) from information_schema.columns where table_schema = current_schema()"
						+ " and table_name in ('bank_statement', 'bank_statement_line') and data_type = 'bytea'")
				.query(Long.class).single()).isZero();
	}

	/** A cancelled payment leaves its line standing, and waiting again. */
	@Test
	void deletingThePaymentEmptiesTheLinesKeyAndKeepsTheLine() {
		db.sql(line(THE_STATEMENT + ", 2, 'B', 'P', null, 38.00, null, '', null, 2028, " + A_PAYMENT))
				.update();

		db.sql("delete from payment").update();

		assertThat(db.sql("select count(*) from bank_statement_line where payment_id is null"
						+ " and order_number in ('A', 'B')").query(Long.class).single()).isEqualTo(2);
	}

	/** The account that took a statement may go, and the name stays. */
	@Test
	void deletingTheAccountEmptiesThePointerAndKeepsTheName() {
		db.sql("delete from account where email = 'izvod@primer.rs'").update();

		assertThat(db.sql("select coalesce(loaded_by::text, 'gone') || ' ' || loaded_by_name from bank_statement"
						+ " where number = 1").query(String.class).single())
				.isEqualTo("gone Blagajnik Probni");
	}
}
