package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Every constraint the table of V16 carries, and the two things V16 changes about
 * what was already there.
 *
 * <p>The change matters more than the table. V7 made `member_number` NOT NULL and PDL
 * P8 says a number is handed out when a payment is recorded, so somebody who had
 * registered and not yet paid had nowhere to stand. The number is optional from here,
 * and the sentence that follows is the one every reader has to know: a row in
 * `competitor` is a person who REGISTERED, and a MEMBER is a row whose number is
 * there.
 *
 * <p>And the number is never handed out twice, which is a sequence rather than a
 * query: `max + 1` reads what is there, and what is there is missing exactly the
 * numbers of the people who asked to be deleted.
 */
class PaymentConstraintsTest extends DatabaseTest {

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

	/** The one table V16 adds. */
	static final List<String> TABLES = List.of("payment");

	/**
	 * Carried by the floor and not by a row, the same exemption {@link AxisConstraintsTest} holds
	 * over {@code race_day_unique} and for the same reason.
	 *
	 * <p>V22 adds {@code payment_competitor_season_unique} over {@code (id, competitor_id, season)}
	 * purely so that {@code membership} can name a receipt, whose it is and which season it is in
	 * one key. It adds no rule: {@code payment_pk} is over {@code id} alone and fires first on
	 * every row that could break it, so no row exists that this one refuses and nothing else does.
	 * The floor below proves that rather than believing it.
	 */
	private static final Set<String> KEYS_THAT_ONLY_EXIST_AS_A_TARGET =
			Set.of("payment_competitor_season_unique");

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String A_MEMBER = "(select id from competitor where member_number = '001000')";
	private static final String AN_APPLICANT =
			"(select id from competitor where referral_code = '00112233445566e2')";
	private static final String A_PRICE_ROW = "(select id from price_row order by sort_order limit 1)";
	private static final String AN_ACCOUNT = "(select id from account where email = 'blagajnik@primer.rs')";
	private static final String AN_INSTANT = "timestamptz '2026-10-02 09:00:00+00'";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender, birth_date,"
			+ " place_id, city, country_id, first_season, "
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	private static final String COLUMNS = "competitor_id, season, reference, price_row_id, amount, currency,"
			+ " fee, method, state, recorded_at, recorded_by, recorded_by_name";

	/**
	 * WHAT ARRIVED RIDES ON THE STATE RATHER THAN BEING A THIRTEENTH ARGUMENT AT FORTY CALL SITES.
	 *
	 * <p>{@code payment_recognised_says_what_arrived} (V42) has the shape
	 * {@code payment_recognised_says_when} and {@code payment_recognised_says_who} (V16) already have:
	 * an awaited payment carries no day, no name and no arrived amount, and a recognised one carries all
	 * three. So a row's state is the only thing that decides it, and reading it off the row the caller
	 * wrote keeps every OTHER row in this list breaking exactly one constraint - which is the whole
	 * point of the list. A row that broke two would say nothing about either.
	 *
	 * <p><b>This derivation is not what proves the new constraint.</b> Its own violations are written
	 * through {@link #paymentWith}, with the amount said out loud, in both directions.
	 */
	private static String payment(String values) {
		return paymentWith(values, values.contains("'awaited'") ? "null" : "38.00");
	}

	/** The same row with what arrived said explicitly, for the cases that are about that column. */
	private static String paymentWith(String values, String received) {
		return "insert into payment (" + COLUMNS + ", received) values (" + values + ", " + received
				+ ")";
	}

	/** An act of the trail that cancels, for the cancelled payments of the rows below (V121). */
	private static final String A_CANCELLATION = "insert into membership_change (competitor_id, season, action,"
			+ " basis_before, reason, decided_by_name, decided_at) values (" + A_MEMBER + ", 2027, 'cancelled',"
			+ " 'payment', 'recordingError', 'Blagajnik Probni', " + AN_INSTANT + ") returning id";

	/** A cancelled payment of the member's 2027, naming the act {@code act} (an SQL expression), or none. */
	private static String cancelled(String act, String reference) {
		return "insert into payment (" + COLUMNS + ", received, cancelled_by_change) select " + A_MEMBER + ", 2027, "
				+ reference + ", " + A_PRICE_ROW + ", 35.00, 'EUR', 3.00, 'paypal', 'cancelled', " + AN_INSTANT + ", "
				+ AN_ACCOUNT + ", 'Blagajnik Probni', 38.00, " + act;
	}

	/** A statement that writes the act and then {@code payments} cancelled payments naming it, in one go. */
	private static String cancelledTimes(int payments) {
		StringBuilder sql = new StringBuilder("with act as (" + A_CANCELLATION + ")");

		for (int one = 1; one < payments; one++) {
			sql.append(", p").append(one).append(" as (").append(cancelled("act.id", "null")).append(" from act)");
		}

		return sql.append(" ").append(cancelled("act.id", "null")).append(" from act").toString();
	}

	/** Waiting: no reference yet, because he has no number yet, and nobody has recognised it. */
	private static final String GOOD_AWAITED = payment(AN_APPLICANT + ", 2028, null, " + A_PRICE_ROW
			+ ", 35.00, 'EUR', 3.00, 'paypal', 'awaited', null, null, null");
	/** Recognised: it says when, and under whose name. */
	private static final String GOOD_RECORDED = payment(A_MEMBER + ", 2028, '2028001000', " + A_PRICE_ROW
			+ ", 4200.00, 'RSD', 0, 'ips', 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT
			+ ", 'Blagajnik Probni'");

	/**
	 * A member with a number, somebody who has registered and has none, an account
	 * to recognise payments with, and one payment already waiting.
	 */
	@BeforeEach
	void probe() {
		db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values ('001000', 'Probni', 'Platisa',"
				+ " 'M', date '1982-02-02', " + A_TOWN + ", null, null, 2027, "
				+ " '00112233445566e1', null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
				+ " timestamptz '2026-09-01 10:00:00+00')").update();
		/* And the row V16 makes possible: registered, no number, not a member yet. */
		db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (null, 'Probni', 'Prijavljeni',"
				+ " 'M', date '1993-03-03', " + A_TOWN + ", null, null, 2027, "
				+ " '00112233445566e2', null, '', false, 'none', 'Otac', 'Ulica 2', 'L',"
				+ " timestamptz '2026-09-01 10:00:00+00')").update();

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', 'blagajnik@primer.rs',"
				+ " (select id from role where code = 'moderator'))").update();

		db.sql(payment(A_MEMBER + ", 2027, '2027001000', " + A_PRICE_ROW + ", 35.00, 'EUR', 3.00, 'paypal',"
				+ " 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT + ", 'Blagajnik Probni'")).update();
	}

	static List<Violation> violations() {
		return List.of(
				Violation.notNull("payment_id_not_null", "id",
						"insert into payment (id, " + COLUMNS + ", received) values (null, " + A_MEMBER
								+ ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal', 'awaited',"
								+ " null, null, null, null)"),
				Violation.of("payment_pk",
						"insert into payment (id, " + COLUMNS + ", received) select id, " + A_MEMBER
								+ ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal', 'awaited',"
								+ " null, null, null, null from payment limit 1"),

				/* A payment about nobody is refused by a trigger since V79 and measured in
				   `TheMoneyOutlivesADeletedMemberTest`. */
				Violation.of("payment_competitor_fk",
						payment("999999, 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal', 'awaited',"
								+ " null, null, null")),

				Violation.notNull("payment_season_not_null", "season",
						payment(A_MEMBER + ", null, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_season_not_before_the_league",
						payment(A_MEMBER + ", 2026, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				/* One payment THAT STANDS per member per season (V121): the probe already holds 2027 for him. */
				Violation.of("payment_one_living_a_season",
						payment(A_MEMBER + ", 2027, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),

				/* THE REFERENCE, which a machine reads off a bank statement. */
				Violation.of("payment_reference_shape",
						payment(A_MEMBER + ", 2028, '2028-1000', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				/* AND ONE ROW FOR EACH WAY THE SHAPE EXACTLY TEN DIGITS (V68, owner, PDL P8,
				   20.10.2026) CAN BE MISSED, which the floor below does not ask for: it wants ONE row per
				   constraint, so the row above would satisfy it on its own and say nothing about the
				   length. Nine and eleven digits are the decision itself; eight is what V16 took ("seven
				   or more") and a new row may no longer have; a letter among ten characters is what a
				   rule that only measured length would let in. Each breaks nothing else (a season nobody
				   holds, no recogniser, awaited), so the failure names this constraint and not another. */
				Violation.of("payment_reference_shape",
						payment(A_MEMBER + ", 2028, '202810000', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_reference_shape",
						payment(A_MEMBER + ", 2028, '20281000000', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_reference_shape",
						payment(A_MEMBER + ", 2028, '20281000', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_reference_shape",
						payment(A_MEMBER + ", 2028, '202810000a', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_living_reference_unique",
						payment(A_MEMBER + ", 2028, '2027001000', " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),

				Violation.notNull("payment_price_row_id_not_null", "price_row_id",
						payment(A_MEMBER + ", 2028, null, null, 35, 'EUR', 0, 'paypal', 'awaited', null,"
								+ " null, null")),
				Violation.of("payment_price_row_fk",
						payment(A_MEMBER + ", 2028, null, 999999, 35, 'EUR', 0, 'paypal', 'awaited', null,"
								+ " null, null")),

				Violation.notNull("payment_amount_not_null", "amount",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", null, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_amount_positive",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 0, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null")),

				Violation.notNull("payment_currency_not_null", "currency",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, null, 0, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_currency_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'USD', 0, 'paypal',"
								+ " 'awaited', null, null, null")),

				Violation.notNull("payment_fee_not_null", "fee",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', null, 'paypal',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_fee_not_negative",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', -1, 'paypal',"
								+ " 'awaited', null, null, null")),
				/* A fee on a dinar payment, which covers an intermediary that account does not
				   have. The owner was explicit: "dinarska uplata je nema". */
				Violation.of("payment_only_euro_carries_a_fee",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 4200, 'RSD', 3, 'ips',"
								+ " 'awaited', null, null, null")),

				Violation.notNull("payment_method_not_null", "method",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, null,"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_method_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'bitcoin',"
								+ " 'awaited', null, null, null")),
				/* AND ONE ROW FOR EACH OF THE THREE WORDS V39 TOOK AWAY, which the floor below does
				   not ask for and which is the whole axis of that migration. The floor wants ONE row
				   per constraint, so `bitcoin` above would satisfy it on its own and say nothing
				   about the three that used to be legal: a constraint written back to V16's four
				   values, or to any three of them, would keep passing.

				   Each of the three is written as a row that breaks NOTHING ELSE - a member, a
				   season nobody holds, an amount, a currency, awaited with no recogniser - so the
				   failure names this constraint and not another. `slip` matters most of the three:
				   it was legal until V39 renamed it, so a migration that dropped `card` and `sepa`
				   and left it would pass everything else in this file. */
				Violation.of("payment_method_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 4200, 'RSD', 0, 'slip',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_method_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'card',"
								+ " 'awaited', null, null, null")),
				Violation.of("payment_method_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'sepa',"
								+ " 'awaited', null, null, null")),

				Violation.notNull("payment_state_not_null", "state",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal', null,"
								+ " null, null, null")),
				/* A third state, written as a RECOGNISED row so that the two biconditionals
				   below are satisfied and this is the only thing it breaks. */
				Violation.of("payment_state_known",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'pending', " + AN_INSTANT + ", " + AN_ACCOUNT + ", 'Blagajnik Probni'")),
				/* AND `reversed`, WHICH WAS A LEGITIMATE ROW OF THIS FILE UNTIL 18.10.2026, written
				   exactly as it was accepted then. The owner overturned the state that day (PDL P8,
				   „Kad se osnov promeni iz „uplata” ili se uplata stornira, zapis o uplati se
				   BRIŠE.”), and V64 is what refuses it: a migration that left the word in place
				   would leave this row standing and this case red. */
				Violation.of("payment_state_known",
						payment(A_MEMBER + ", 2029, '2029001000', " + A_PRICE_ROW + ", 40.00, 'EUR', 3.00,"
								+ " 'paypal', 'reversed', " + AN_INSTANT + ", " + AN_ACCOUNT
								+ ", 'Blagajnik Probni'")),

				/* A CANCELLED PAYMENT NAMES THE ACT THAT CANCELLED IT, and only a cancelled one does; the act is one
				   that exists, and it cancels one payment (V121, owner, 19.12.2026). */
				Violation.of("payment_a_cancellation_is_named",
						"with act as (" + A_CANCELLATION + ") " + cancelled("null", "null") + " from act"),
				Violation.of("payment_a_cancellation_is_named",
						"with act as (" + A_CANCELLATION + ") insert into payment (" + COLUMNS
								+ ", received, cancelled_by_change) select " + A_MEMBER + ", 2028, null, " + A_PRICE_ROW
								+ ", 35.00, 'EUR', 3.00, 'paypal', 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT
								+ ", 'Blagajnik Probni', 38.00, act.id from act"),
				Violation.of("payment_cancelled_by_change_fk", cancelled("999999", "null")),
				Violation.of("payment_cancelled_by_change_unique", cancelledTimes(2)),

				/* RECOGNISED SAYS WHEN AND BY WHOM, both directions of each. */
				Violation.of("payment_recognised_says_when",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', null, " + AN_ACCOUNT + ", 'Blagajnik Probni'")),
				Violation.of("payment_recognised_says_when",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', " + AN_INSTANT + ", null, null")),
				Violation.of("payment_recognised_says_who",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT + ", null")),
				Violation.of("payment_recognised_says_who",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, 'Blagajnik Probni'")),
				/* AND WHAT ARRIVED IS SAID EXACTLY WHEN THOSE TWO ARE, in both directions, and a
				   recognised row that says nothing arrived is the shape every fixture in this repository
				   held until V42 - so this is the case that would have told them so. */
				Violation.of("payment_recognised_says_what_arrived",
						paymentWith(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT + ", 'Blagajnik Probni'",
								"null")),
				Violation.of("payment_recognised_says_what_arrived",
						paymentWith(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'awaited', null, null, null", "38.00")),

				/* AND MONEY THAT ARRIVED IS MONEY. A nought would be a moderator recording that nothing
				   came while recording that something did; the owner settled that an empty field and a
				   typed nought are one state and belong at the other door (PDL 19, point 5), so this
				   column never carries one. The row is otherwise a legal recognised payment, so it
				   breaks this and nothing else. */
				Violation.of("payment_received_positive",
						paymentWith(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT + ", 'Blagajnik Probni'",
								"0")),

				Violation.of("payment_recorded_by_name_not_blank",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', " + AN_INSTANT + ", " + AN_ACCOUNT + ", '   '")),
				Violation.of("payment_recorded_by_fk",
						payment(A_MEMBER + ", 2028, null, " + A_PRICE_ROW + ", 35, 'EUR', 0, 'paypal',"
								+ " 'recorded', " + AN_INSTANT + ", 999999, 'Blagajnik Probni'")));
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
	void everyConstraintOnThePaymentHasARowThatBreaksIt() {
		String tables = TABLES.stream().map(name -> "'" + name + "'").collect(Collectors.joining(", "));
		String relations = " = any (array[" + tables + "]::regclass[])";

		List<String> declared = db
				.sql("select con.conname from pg_constraint con where con.conrelid" + relations
						+ " union all "
						+ "select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid" + relations + " and idx.indisunique"
						+ " and not exists (select 1 from pg_constraint own where own.conindid = idx.indexrelid)")
				.query(String.class)
				.list();

		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());
		Set<String> answeredFor = new HashSet<>(covered);
		answeredFor.addAll(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);

		assertThat(declared).isNotEmpty();
		assertThat(answeredFor).containsExactlyInAnyOrderElementsOf(declared);

		/* And the exemption is one key rather than a place to put anything awkward: a constraint
		   named there and also given a row would make the set above pass while saying nothing. */
		assertThat(covered).doesNotContainAnyElementsOf(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);

		/* AND THE EXEMPTION ITSELF HAS A FLOOR, derived rather than trusted, the one
		   AxisConstraintsTest carries. A name belongs there only if no row can break it, and that
		   is true exactly when its columns strictly contain the columns of some OTHER unique key
		   on the same table: the narrower one is checked first and always fires instead.

		   DISTINCT, which the Axis copy does not need and this one did: until V121 the key here
		   contained TWO narrower keys - `payment_pk` over (id) and `payment_one_a_season` over
		   (competitor_id, season), an index over the payments that stand since then - so the join
		   matched it once per narrower key and the name came back twice. Measured rather than foreseen: without it this failed asking for a list that
		   held one name to equal a list that held the same name twice, which says nothing about
		   any key. A key that is unbreakable through two others is not more exempt than one. */
		List<String> reallyUnbreakable = db
				.sql("select distinct wide.conname from pg_constraint wide join pg_constraint narrow"
						+ "   on narrow.conrelid = wide.conrelid and narrow.oid <> wide.oid"
						+ " where wide.conrelid" + relations
						+ "   and wide.contype in ('u', 'p') and narrow.contype in ('u', 'p')"
						+ "   and narrow.conkey <@ wide.conkey and narrow.conkey <> wide.conkey")
				.query(String.class)
				.list();

		assertThat(reallyUnbreakable)
				.as("a key is exempted that some row could actually break, or one that could not is missing")
				.containsExactlyInAnyOrderElementsOf(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);
	}

	static List<String> legitimateRows() {
		return List.of(GOOD_AWAITED, GOOD_RECORDED,
				/* A cancelled payment of 2027 beside the one of 2027 that stands, with the same reference: the
				   two uniquenesses are over the payments that stand (V121). */
				"with act as (" + A_CANCELLATION + ") " + cancelled("act.id", "'2027001000'") + " from act");
	}

	@ParameterizedTest
	@MethodSource("legitimateRows")
	void aLegitimateRowIsAccepted(String insert) {
		assertThat(db.sql(insert).update()).isOne();
	}

	/**
	 * SOMEBODY WHO HAS REGISTERED AND NOT PAID CAN EXIST, which is the whole of what
	 * V16 changes about V7.
	 *
	 * <p>The probe writes him, so this reads him back and says what he is: a row in
	 * `competitor` with no number. Before this migration that insert was refused
	 * outright, and PDL P8's "registrovan a neplacen clan nema clanski broj" had
	 * nowhere to be true.
	 */
	@Test
	void aPersonMayRegisterBeforeHeHasANumber() {
		assertThat(db.sql("select count(*) from competitor where member_number is null")
				.query(Long.class)
				.single())
				.as("somebody who registered and has not paid cannot be written at all")
				.isOne();

		assertThat(db.sql("select count(*) from competitor").query(Long.class).single()).isEqualTo(2L);
	}

	/**
	 * And two of them may exist at once, which a unique key over the number would
	 * refuse if it treated nulls as equal.
	 *
	 * <p>Registration opens on 1 October and the money arrives over days: on the
	 * morning of the second day there are many of these and not one.
	 */
	@Test
	void manyPeopleMayBeWaitingForANumberAtOnce() {
		assertThat(db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (null, 'Treci',"
				+ " 'Prijavljeni', 'F', date '1995-05-05', " + A_TOWN + ", null, null, 2027,"
				+ " '00112233445566e3', null, '', false, 'none', 'Otac', 'Ulica 3', 'S',"
				+ " timestamptz '2026-09-01 10:00:00+00')").update())
				.as("a second person could not wait for a number while the first was waiting")
				.isOne();
	}

	/**
	 * The number sequence only ever goes up, and deleting the member who held the
	 * highest one does not give it back.
	 *
	 * <p>PDL P8, 31.07.2026: "Sledeci broj je jedan iznad NAJVISEG IKAD dodeljenog,
	 * nikad prvi slobodan", and the reason is P23: a member may ask to be deleted,
	 * and his number stands in old results and on a printed card. This is why it is a
	 * sequence and not `max + 1`, and it is the one thing about the number that a
	 * query cannot say.
	 */
	@Test
	void theNumberSequenceNeverHandsOneOutTwice() {
		long first = db.sql("select nextval('member_number_seq')").query(Long.class).single();
		long second = db.sql("select nextval('member_number_seq')").query(Long.class).single();

		assertThat(second).as("the sequence stood still").isEqualTo(first + 1);

		db.sql("delete from competitor where member_number = '001000'").update();

		assertThat(db.sql("select nextval('member_number_seq')").query(Long.class).single())
				.as("deleting a member put a number back into circulation")
				.isEqualTo(second + 1);
	}

	/**
	 * A payment does not outlive the person it was for, and the price row it names
	 * cannot be deleted while it does.
	 */
	@Test
	void thePaymentGoesWithThePersonAndHoldsThePriceRow() {
		assertThat(db.sql("select count(*) from payment").query(Long.class).single()).isOne();

		assertThatThrownBy(() -> db.sql("delete from price_row where id = " + A_PRICE_ROW).update())
				.as("a price row left while a payment still named it")
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining("payment_price_row_fk");
	}

	/**
	 * And the account that recognised a payment may go, and the payment keeps the
	 * name it was recognised under.
	 *
	 * <p>The same finding a round on 11.09.2026 returned against V9: a check that
	 * demanded the account be there for every recognised row would have made the
	 * delete fail outright, which is not what ON DELETE SET NULL says and not what
	 * PDL P23 allows. The tie is to the NAME, so the two do not disagree.
	 */
	@Test
	void theCashierMayGoAndThePaymentKeepsHisName() {
		assertThat(db.sql("delete from account where email = 'blagajnik@primer.rs'").update())
				.as("somebody who has recognised a payment can no longer have his account deleted")
				.isOne();

		assertThat(db
				.sql("select recorded_by_name || ' | ' || coalesce(recorded_by::text, 'bez naloga')"
						+ " from payment")
				.query(String.class)
				.single())
				.as("the payment lost the name it was recognised under")
				.isEqualTo("Blagajnik Probni | bez naloga");
	}
}
