package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * EVERY CONSTRAINT OF THE TRAIL V63 ADDS, {@code membership_change}, AND THAT IT IS WRITTEN ONCE.
 *
 * <p>The owner, 18.10.2026 (PDL P8): „Trag storna i promene osnova zivi u posebnom zapisu koji se ne
 * menja, BEZ iznosa. Nosi clana, sezonu, radnju, osnov pre i posle, ko i kada." So the cases below are
 * that sentence taken apart: every column it names is here and nothing else is, a row says the
 * member, the season, the action, the bases, who and when, and once written it does not change. The
 * shape is {@link BalanceConstraintsTest}'s, whose table this trail sits beside.
 */
class MembershipChangeConstraintsTest extends DatabaseTest {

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

	/** The table V63 adds. */
	static final List<String> TABLES = List.of("membership_change");

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String THE_MODERATOR = "(select id from account where email = 'moderator@primer.rs')";

	private static final String HIS_OWN_ACCOUNT = "(select id from account where email = 'clan@primer.rs')";

	private static final String THE_MEMBER = "(select id from competitor where member_number = '006000')";

	/** A second member, with no account, so that deleting him is not refused by V23's restrict. */
	private static final String A_MEMBER_WITH_NO_ACCOUNT =
			"(select id from competitor where member_number = '006001')";

	private static final String AN_INSTANT = "timestamptz '2026-10-18 09:00:00+00'";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	private static final String COLUMNS = "competitor_id, season, action, basis_before, basis_after,"
			+ " decided_by, decided_by_name, decided_at";

	/**
	 * A ROW OF THE TRAIL, and a cancellation in it says why (V121): every row written here that names the action
	 * {@code cancelled} carries the reason {@code recordingError}, so each row breaks the one rule it is written
	 * for. The rows about the reason and the note say theirs themselves ({@link #changeSaying}).
	 */
	private static String change(String values) {
		return changeSaying(values, values.contains("'cancelled'") ? "'recordingError'" : "null", "null");
	}

	private static String changeSaying(String values, String reason, String note) {
		return "insert into membership_change (" + COLUMNS + ", reason, note) values (" + values + ", " + reason
				+ ", " + note + ")";
	}

	/** A row that remembers how far the book had come (V126), with the reason it says. */
	private static String remembering(String values, String reason, String bookReached) {
		return "insert into membership_change (" + COLUMNS + ", reason, note, book_reached) values (" + values + ", "
				+ reason + ", " + ("'other'".equals(reason) ? "'zato'" : "null") + ", " + bookReached + ")";
	}

	/** A cancellation that frees the line NALOG-1 of a bank statement (V126), with the reason it says. */
	private static String freeing(String reason) {
		return "insert into membership_change (" + COLUMNS + ", reason, note, freed_statement_line_id) values ("
				+ THE_MEMBER + ", " + A_GOOD_CANCELLATION + ", " + reason + ", " + ("'other'".equals(reason) ? "'zato'"
				: "null") + ", (select id from bank_statement_line where order_number = 'NALOG-1'))";
	}

	private static String changeWithId(String id, String values) {
		return "insert into membership_change (id, " + COLUMNS + ", reason, note) values (" + id + ", " + values
				+ ", 'recordingError', null)";
	}

	/** The rest of a good row after the member, so each violation changes exactly one thing. */
	private static final String A_GOOD_CANCELLATION = "2028, 'cancelled', 'payment', null, " + THE_MODERATOR
			+ ", 'Moderator Probni', " + AN_INSTANT;

	private static final String THE_ROW_ALREADY_THERE = change(THE_MEMBER + ", " + A_GOOD_CANCELLATION);

	private static final String THE_KEY_ALREADY_THERE = "(select id from membership_change order by id limit 1)";

	static List<Violation> violations() {
		return List.of(
				Violation.notNull("membership_change_id_not_null", "id",
						changeWithId("null", THE_MEMBER + ", " + A_GOOD_CANCELLATION)),
				Violation.of("membership_change_pk",
						changeWithId(THE_KEY_ALREADY_THERE, A_MEMBER_WITH_NO_ACCOUNT + ", " + A_GOOD_CANCELLATION)),

				/* WHOSE: a trail about a member who does not exist. A trail about nobody is refused by a
				   trigger since V79 and measured in `TheMoneyOutlivesADeletedMemberTest`. */
				Violation.of("membership_change_competitor_fk", change("999999, " + A_GOOD_CANCELLATION)),

				/* WHICH SEASON, and never one before the league. */
				Violation.notNull("membership_change_season_not_null", "season",
						change(THE_MEMBER + ", null, 'cancelled', 'payment', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),
				Violation.of("membership_change_season_not_before_the_league",
						change(THE_MEMBER + ", 2026, 'cancelled', 'payment', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* WHAT WAS DONE. The unknown action carries a basis after, so the rule about what a
				   cancellation leaves is satisfied and this row breaks the vocabulary alone. */
				Violation.notNull("membership_change_action_not_null", "action",
						change(THE_MEMBER + ", 2028, null, 'payment', 'feeExempt', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),
				Violation.of("membership_change_action_known",
						change(THE_MEMBER + ", 2028, 'paused', 'payment', 'feeExempt', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* THE BASIS BEFORE, there for everything but a reactivation, which starts from nothing (V121), and
				   one of the three. Broken from both sides. */
				Violation.of("membership_change_only_a_reactivation_starts_from_nothing",
						change(THE_MEMBER + ", 2028, 'basisChanged', null, 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),
				Violation.of("membership_change_only_a_reactivation_starts_from_nothing",
						change(THE_MEMBER + ", 2028, 'reactivated', 'feeExempt', 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* WHY (V121, owner 19.12.2026): one of the four reasons, on a cancellation and only there, with
				   the note the reason other may not go without, never blank, „Stornirana uplata” only of money paid
				   (a payment or a balance), and a balance left for two reasons and no other (19.12.2026). */
				Violation.of("membership_change_reason_known",
						changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'disqualified'", "null")),
				Violation.of("membership_change_a_cancellation_says_why",
						changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "null", "null")),
				Violation.of("membership_change_only_a_cancellation_says_why",
						changeSaying(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'feeExempt', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "'withdrawal'", "null")),
				Violation.of("membership_change_only_a_cancellation_says_why",
						changeSaying(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'feeExempt', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "null", "'napomena'")),
				Violation.of("membership_change_another_reason_is_explained",
						changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'other'", "null")),
				Violation.of("membership_change_note_not_blank",
						changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'withdrawal'", "'   '")),
				Violation.of("membership_change_a_reversed_payment_held_money",
						changeSaying(THE_MEMBER + ", 2028, 'cancelled', 'feeExempt', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "'paymentReversed'", "null")),
				Violation.of("membership_change_a_balance_is_left_two_ways",
						changeSaying(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "'withdrawal'", "null")),
				Violation.of("membership_change_a_balance_is_left_two_ways",
						changeSaying(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "'other'", "'zato'")),
				/* HOW FAR THE BOOK HAD COME (V126, „Granica u tragu storna”, and one threshold for every act that ends a
				   pass, review of PR 936, round five): a withdrawal, a change from an exemption and a reactivation end no
				   pass, so none of them may carry it. */
				Violation.of("membership_change_book_reached_by_a_pass_that_ended",
						remembering(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'withdrawal'", "7")),
				Violation.of("membership_change_book_reached_by_a_pass_that_ended",
						remembering(THE_MEMBER + ", 2028, 'basisChanged', 'feeExempt', 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "null", "7")),
				Violation.of("membership_change_book_reached_by_a_pass_that_ended",
						remembering(THE_MEMBER + ", 2028, 'reactivated', null, 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT, "null", "7")),
				/* „GREŠKA U EVIDENCIJI” AND NO OTHER ACT FREES A LINE (owner, 20.12.2026, PDL „1f” (b) and „1g”, V126). */
				Violation.of("membership_change_only_an_error_frees_a_line", freeing("'withdrawal'")),
				Violation.of("membership_change_only_an_error_frees_a_line", freeing("'paymentReversed'")),
				Violation.of("membership_change_basis_before_known",
						change(THE_MEMBER + ", 2028, 'basisChanged', 'honorary', 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* THE BASIS AFTER, one of the three when there is one. */
				Violation.of("membership_change_basis_after_known",
						change(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'honorary', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* A CANCELLATION LEAVES NO BASIS AND ONLY A CANCELLATION DOES: broken from both sides. */
				Violation.of("membership_change_a_cancellation_leaves_no_basis",
						change(THE_MEMBER + ", 2028, 'cancelled', 'payment', 'feeExempt', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),
				Violation.of("membership_change_a_cancellation_leaves_no_basis",
						change(THE_MEMBER + ", 2028, 'basisChanged', 'payment', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* AND A CHANGE CHANGES SOMETHING. */
				Violation.of("membership_change_a_change_changes_the_basis",
						change(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'payment', " + THE_MODERATOR
								+ ", 'Moderator Probni', " + AN_INSTANT)),

				/* WHO, by an account that exists, and by a name that says something. */
				Violation.of("membership_change_decided_by_fk",
						change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, 999999,"
								+ " 'Moderator Probni', " + AN_INSTANT)),
				Violation.notNull("membership_change_decided_by_name_not_null", "decided_by_name",
						change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, " + THE_MODERATOR
								+ ", null, " + AN_INSTANT)),
				Violation.of("membership_change_decided_by_name_not_blank",
						change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, " + THE_MODERATOR
								+ ", '   ', " + AN_INSTANT)),

				/* WHEN. */
				Violation.notNull("membership_change_decided_at_not_null", "decided_at",
						change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, " + THE_MODERATOR
								+ ", 'Moderator Probni', null")));
	}

	@BeforeEach
	void aMemberHisAccountAModeratorAndOneLineOfTrail() {
		competitor("006000", "Clan", "00112233445566d1");
		competitor("006001", "Bez Naloga", "00112233445566d2");

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Moderator',"
				+ " 'Probni', 'moderator@primer.rs', (select id from role where code = 'moderator'))")
				.update();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni',"
				+ " 'Clan', 'clan@primer.rs', (select id from role where code = 'moderator'), " + THE_MEMBER + ")")
				.update();

		db.sql(THE_ROW_ALREADY_THERE).update();

		/* A LINE OF A BANK STATEMENT WITH ITS SURPLUS STANDING, so a cancellation may free it (V126). */
		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
						+ " values ('160-0000000000000-00', 1, date '2027-11-20', timestamptz '2027-11-20 10:00:00+00',"
						+ " 'Blagajnik') returning id")
				.query(Long.class).single();
		db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose, season)"
						+ " values (?, 1, 'NALOG-1', 'Probni Clan', 6000.00, 'clanarina', 2028)")
				.param(statement).update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, statement_line_id,"
						+ " occurred_at, recorded_by_name) values (" + THE_MEMBER + ", 1200, 'RSD', 'overpayment', 2028,"
						+ " (select id from bank_statement_line where order_number = 'NALOG-1'), " + AN_INSTANT
						+ ", 'Blagajnik')")
				.update();
	}

	/**
	 * A LINE IS FREED ONLY WHILE ITS SURPLUS STANDS, and so once for each surplus (owner, 20.12.2026, PDL „1g”, V126):
	 * the second „Greška u evidenciji” naming the same line, with no new surplus between, is refused, as SQLSTATE 23505.
	 */
	@Test
	void aLineIsFreedOnceForEachSurplus() {
		assertThat(db.sql(freeing("'recordingError'")).update()).isOne();
		assertThatThrownBy(() -> db.sql(freeing("'recordingError'")).update())
				.isInstanceOf(org.springframework.dao.DuplicateKeyException.class)
				.hasMessageContaining("has no surplus standing to free");
	}

	private void competitor(String number, String last, String code) {
		db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Probni', ?, 'M',"
						+ " date '1982-02-02', " + A_TOWN + ", null, null, 2027, "
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, last, code).update();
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
				change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				change(THE_MEMBER + ", 2028, 'cancelled', 'feeExempt', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				change(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				change(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'feeExempt', " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				change(THE_MEMBER + ", 2028, 'basisChanged', 'feeExempt', 'payment', " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				/* „Moderator i superadmin smeju da rade na sopstvenom redu, uz trag koji ih imenuje"
				   (18.10.2026): the member's own account acting on his own season. */
				change(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'feeExempt', " + HIS_OWN_ACCOUNT
						+ ", 'Probni Clan', " + AN_INSTANT),
				/* The four reasons, the note beside any of them, and the reactivation from nothing (V121). */
				changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'paymentReversed'", "null"),
				changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'withdrawal'", "'preselio se'"),
				changeSaying(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'other'", "'greska kod banke'"),
				changeSaying(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT, "'recordingError'", "null"),
				changeSaying(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT, "'paymentReversed'", "null"),
				change(THE_MEMBER + ", 2028, 'reactivated', null, 'payment', " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT),
				/* A cancellation of a payment that left the credit, for either reason that leaves it (V126). */
				remembering(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'paymentReversed'", "7"),
				remembering(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'other'", "7"),
				/* Every act that ends a pass: an error, a balance left, a payment made an exemption. */
				remembering(THE_MEMBER + ", " + A_GOOD_CANCELLATION, "'recordingError'", "7"),
				remembering(THE_MEMBER + ", 2028, 'cancelled', 'balance', null, " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT, "'paymentReversed'", "7"),
				remembering(THE_MEMBER + ", 2028, 'basisChanged', 'payment', 'feeExempt', " + THE_MODERATOR
						+ ", 'Moderator Probni', " + AN_INSTANT, "null", "7"),
				/* „Greška u evidenciji” freeing the line whose surplus stands (V126). */
				freeing("'recordingError'"),
				/* And an account already gone, its name standing. */
				change(THE_MEMBER + ", 2028, 'cancelled', 'payment', null, null, 'Moderator Probni', "
						+ AN_INSTANT));
	}

	/** A row that breaks nothing goes in, so no constraint above may be one that refuses everything. */
	@ParameterizedTest
	@MethodSource("legitimateRows")
	void aLegitimateRowIsAccepted(String insert) {
		assertThat(db.sql(insert).update()).isOne();
	}

	/**
	 * THESE COLUMNS AND NO OTHERS, and the one that must never arrive is an amount: „BEZ iznosa ...
	 * Iznos se ne belezi, u skladu sa odlukom da se zapis o uplati brise" (18.10.2026).
	 */
	@Test
	void theTrailCarriesTheseColumnsAndNoAmount() {
		assertThat(db.sql("select column_name from information_schema.columns where table_schema ="
						+ " current_schema() and table_name = 'membership_change' order by ordinal_position")
				.query(String.class).list())
				.containsExactly("id", "competitor_id", "season", "action", "basis_before", "basis_after",
						"decided_by", "decided_by_name", "decided_at", "reason", "note", "book_reached",
						"freed_statement_line_id");
	}

	/** A line of the trail is written once. Asked over the season, which a correction would move. */
	@Test
	void theSeasonOnALineCannotBeRewritten() {
		assertThatThrownBy(() -> db.sql("update membership_change set season = 2029").update())
				.hasMessageContaining("cannot be changed once written");
	}

	/**
	 * EVERY OTHER COLUMN OF A WRITTEN LINE IS HELD TOO, one case for each, because the trigger compares the
	 * row as a whole and a later {@code create or replace function} that left a column out of the
	 * comparison (the member, the action, either basis, the moment) would pass the two cases above, which
	 * move only the season and the name. Each update changes the one column; the message asked for is the
	 * trigger's, which runs before the schema's own checks, so a column dropped from the comparison is
	 * answered by a different refusal or by none. The member is the one column with a refusal of its own:
	 * it may be forgotten when he is deleted (V79) and never pointed at somebody else.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"competitor_id = (select id from competitor where member_number = '006001') | cannot be made to name somebody else",
			"action = 'basisChanged' | cannot be changed once written",
			"basis_before = 'balance' | cannot be changed once written",
			"basis_after = 'feeExempt' | cannot be changed once written",
			"decided_at = timestamptz '2026-10-19 09:00:00+00' | cannot be changed once written",
			"reason = 'withdrawal' | cannot be changed once written",
			"note = 'kasnije' | cannot be changed once written",
			"book_reached = 7 | cannot be changed once written",
			"freed_statement_line_id = 7 | cannot be changed once written"})
	void everyOtherColumnOfAWrittenLineIsHeldToo(String assignment, String refusal) {
		assertThatThrownBy(() -> db.sql("update membership_change set " + assignment).update())
				.as("%s was let through", assignment)
				.hasMessageContaining(refusal);
	}

	/** Nor who did it, which is a second case because the first refusal aborts the transaction. */
	@Test
	void whoDidItCannotBeRewrittenEither() {
		assertThatThrownBy(() -> db.sql("update membership_change set decided_by_name = 'Neko Drugi'").update())
				.hasMessageContaining("cannot be changed once written");
	}

	/** Nor pointed at another account: the key may be forgotten, never re-pointed. */
	@Test
	void theAccountMayNotBePointedAtSomebodyElse() {
		assertThatThrownBy(() -> db.sql("update membership_change set decided_by = " + HIS_OWN_ACCOUNT).update())
				.hasMessageContaining("cannot be made to name somebody else");
	}

	/**
	 * BUT THE ACCOUNT MAY GO, and the line stays with the name it was written under (PDL P23; the
	 * cascade arrives as an update, which is why the trigger lets that one key go to null).
	 */
	@Test
	void deletingTheAccountEmptiesThePointerAndKeepsTheName() {
		db.sql("delete from account where email = 'moderator@primer.rs'").update();

		assertThat(db.sql("select coalesce(decided_by::text, 'gone') || ' ' || decided_by_name"
						+ " from membership_change").query(String.class).list())
				.containsExactly("gone Moderator Probni");
	}

	/**
	 * AND THE TRAIL OF A DELETED MEMBER STAYS, WITHOUT HIM (V79; PDL, 29.10.2026, „ostaju bez imena").
	 *
	 * <p>Read as the whole table and not through a join onto {@code competitor}: a join drops a row
	 * without a member, so it would say the same thing whether the trail stayed or went with him.
	 */
	@Test
	void deletingAMemberLeavesHisTrailWithoutHim() {
		db.sql(change(A_MEMBER_WITH_NO_ACCOUNT + ", " + A_GOOD_CANCELLATION)).update();

		long before = db.sql("select count(*) from membership_change").query(Long.class).single();

		db.sql("delete from competitor where member_number = '006001'").update();

		assertThat(db.sql("select coalesce(c.member_number, 'nobody') from membership_change t"
						+ " left join competitor c on c.id = t.competitor_id order by 1").query(String.class).list())
				.as("the trail of the deleted member did not stay, or stayed naming him, or took the"
						+ " other member's with it")
				.hasSize((int) before)
				.contains("006000", "nobody")
				.doesNotContain("006001");
	}
}
