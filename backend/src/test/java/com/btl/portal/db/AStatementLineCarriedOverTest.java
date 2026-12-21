package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V127 OVER A DATABASE THAT ALREADY HOLDS WHAT A REAL ONE HOLDS (`btl/CLAUDE.md`, section 11), by the shape of
 * {@link MembershipCarriedOverTest}: what the migration made is taken away, the lines are written as production and QA
 * hold them, and the migration itself runs over them.
 *
 * <p><b>What was there, read off production on 20.12.2026 before the migration was written:</b> 8 lines, 5 booked
 * and 3 set aside, every one with {@code waits_because} empty. QA may hold a line that waited with a reason, so one
 * such line is here too: the column goes and the line stays, and nothing else about any line moves. The new columns
 * of the credit are empty on every line, and the checks on them hold over all of them, which is the proof that the
 * new rules meet the old rows; and the tables of unbinding and of the lines whose man went start empty.
 */
class AStatementLineCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void linesAsTheyStoodBeforeV127() {
		jdbc.execute("drop table bank_statement_line_unbound");
		jdbc.execute("drop table bank_statement_line_man_gone");
		jdbc.execute("alter table bank_statement_line drop column credited_at cascade,"
				+ " drop column credited_by cascade, drop column credited_by_name cascade");
		jdbc.execute("alter table bank_statement_line add column waits_because text,"
				+ " add constraint bank_statement_line_waits_for_a_known_reason check (waits_because in"
				+ " ('noReference', 'unknownReference', 'anotherSeason', 'notInDinars', 'notTheExpectedAmount',"
				+ " 'notBooked')),"
				+ " add constraint bank_statement_line_booked_or_waiting check (payment_id is null or waits_because is null)");

		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
				+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
				+ " health_statement_at) values ('008127', 'Zatecen', 'Platisa', 'M', date '1990-05-15',"
				+ " (select id from place where rank = 1), 2027, '00112233445566f7', '', false, 'none', 'Otac',"
				+ " 'Ulica 1', 'M', now())").update();
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state,"
				+ " recorded_at, recorded_by_name, received) values ((select id from competitor where member_number"
				+ " = '008127'), 2027, (select id from price_row order by id limit 1), 4800.00, 'RSD', 0, 'ips',"
				+ " 'recorded', now(), 'Blagajnik Zatecen', 4800.00)").update();
		db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name) values"
				+ " ('105-0000000003284-71', 1, date '2026-11-20', now(), 'Blagajnik Zatecen')").update();

		String line = "insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose,"
				+ " season, payment_id, waits_because, set_aside_at, set_aside_by_name) values ((select id from"
				+ " bank_statement), ?, ?, 'ZATECEN PLATISA', 4800.00, 'Clanarina', 2027, ?, ?, ?, ?)";

		db.sql(line).params(1, "N1", db.sql("select id from payment").query(Long.class).single(), null, null, null)
				.update();
		db.sql(line).params(2, "N2", null, null, java.sql.Timestamp.valueOf("2026-11-21 10:00:00"), "Blagajnik Zatecen")
				.update();
		db.sql(line).params(3, "N3", null, "noReference", null, null).update();
	}

	@Test
	void itRunsOverThemAndEveryLineStaysWhatItWas() {
		List<String> before = lines();

		jdbc.execute(migrationSql("127"));

		assertThat(lines()).isEqualTo(before);
		assertThat(db.sql("select count(*) from bank_statement_line where credited_at is not null or credited_by is not null"
				+ " or credited_by_name is not null").query(Long.class).single()).isZero();
		assertThat(db.sql("select count(*) from information_schema.columns where table_name = 'bank_statement_line'"
				+ " and column_name = 'waits_because'").query(Long.class).single()).as("the kept reason stayed").isZero();
		assertThat(db.sql("select count(*) from bank_statement_line_unbound").query(Long.class).single()).isZero();
		assertThat(db.sql("select count(*) from bank_statement_line_man_gone").query(Long.class).single())
				.as("no line is marked as one whose man went").isZero();

		/* AND THE NEW RULES ARE RULES OVER THEM: a booked line cannot also be credited. */
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> db.sql("update bank_statement_line set credited_at ="
						+ " now(), credited_by_name = 'Probni' where order_number = 'N1'").update())
				.hasMessageContaining("bank_statement_line_credited_is_neither_booked_nor_set_aside");
	}

	private List<String> lines() {
		return db.sql("select order_number || '|' || coalesce(payment_id::text, '-') || '|' || coalesce(set_aside_by_name,"
						+ " '-') || '|' || amount || '|' || season from bank_statement_line order by order_number")
				.query(String.class).list();
	}
}
