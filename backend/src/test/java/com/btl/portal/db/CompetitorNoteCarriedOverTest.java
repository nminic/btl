package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V146 OVER MEMBERS WHO ALREADY STAND (the repository's {@code CLAUDE.md}, section 11): one with a number and one who has
 * only raced, and an administrator. The migration leaves every row as it is, says nothing of anybody, and a note can then
 * be written about a member who was there before it. The undoing is one {@code drop table}.
 */
class CompetitorNoteCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private List<Map<String, Object>> everybody() {
		return jdbc.queryForList("select * from competitor order by id");
	}

	@Test
	void theMigrationRunsOverMembersAndSaysNothingOfAnybody() {
		jdbc.execute("drop table competitor_note cascade");

		for (String number : new String[] {"009971", null}) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values (?, 'Zatecen', 'Beleznik', 'M', date '1990-01-01',"
							+ " (select id from place where rank = 1), 2027, substr(md5(coalesce(?, 'beleska')), 1, 16), '',"
							+ " false, 'none', 'Otac', 'Ulica 1', 'M', now())")
					.param(number).param(number).update();
		}

		db.sql("insert into account (first_name, last_name, email, role_id) values"
				+ " ('Zatecen', 'Pisac', 'zatecen-pisac@primer.rs', (select id from role where code = 'superadmin'))").update();
		List<Map<String, Object>> before = everybody();

		jdbc.execute(migrationSql("146"));

		assertThat(everybody()).hasSizeGreaterThanOrEqualTo(2).isEqualTo(before);
		assertThat(db.sql("select count(*) from competitor_note").query(Long.class).single()).isZero();
		assertThat(db.sql("insert into competitor_note (competitor_id, body, written_at, written_by, written_by_name)"
				+ " select c.id, 'zateceni', now(), a.id, 'Zatecen Pisac' from competitor c, account a"
				+ " where c.member_number = '009971' and a.email = 'zatecen-pisac@primer.rs'").update()).isOne();
	}
}
